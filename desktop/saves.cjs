const fs = require('node:fs');
const { homedir } = require('node:os');
const { isAbsolute, join } = require('node:path');
const { randomUUID } = require('node:crypto');

const MAX_BYTES = 64 * 1024 * 1024;

function xdgDirectory(variable, fallback) {
  const root = process.env[variable];
  return join(root && isAbsolute(root) ? root : join(homedir(), fallback), 'skyvale');
}

// The renderer owns migration and validation of individual worlds. A truncated
// document, unrelated JSON or missing envelope must never replace a good backup.
function validSnapshot(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > MAX_BYTES) return false;
  try {
    const value = JSON.parse(text);
    return value?.schema === 2 && Array.isArray(value.worlds) &&
      value.settings !== null && typeof value.settings === 'object' && !Array.isArray(value.settings) &&
      (value.active === null || typeof value.active === 'string');
  } catch {
    return false;
  }
}

function readSnapshot(path) {
  const info = fs.lstatSync(path, { throwIfNoEntry: false });
  if (!info || info.size > MAX_BYTES) return null;
  if (!info.isFile()) throw new Error(`Expected a regular save file at ${path}`);
  const text = fs.readFileSync(path, 'utf8');
  return validSnapshot(text) ? text : null;
}

function replace(path, text) {
  const tmp = `${path}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(tmp, text, { flag: 'wx', mode: 0o600, flush: true });
    fs.renameSync(tmp, path);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

function createSaveStore(directory = xdgDirectory('XDG_DATA_HOME', '.local/share')) {
  const primary = join(directory, 'saves.json');
  const backup = `${primary}.bak`;
  let recovering = false;
  return {
    read() {
      let damaged = false;
      for (const path of [primary, backup]) {
        try {
          const text = readSnapshot(path);
          if (text !== null) return text;
          if (fs.existsSync(path)) damaged = true;
        } catch (error) {
          damaged = true;
          console.error('Skyvale could not read a save:', error.message);
        }
      }
      // Library treats null as a fresh install and invalid JSON as read-only.
      return damaged ? '' : null;
    },
    backup() {
      // Library rejected a primary with valid JSON but invalid world content.
      // Don't rotate that file onto the only recoverable snapshot on next save.
      recovering = true;
      try { return readSnapshot(backup); } catch { return null; }
    },
    write(text) {
      if (!validSnapshot(text)) return false;
      try {
        fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
        const current = recovering ? null : readSnapshot(primary);
        if (current === text) return true;
        // On first launch create both copies. After recovery retain the intact
        // backup until the new primary has itself been read successfully.
        if (current) replace(backup, current);
        else if (!readSnapshot(backup)) {
          if (fs.existsSync(primary) || fs.existsSync(backup)) return false;
          replace(backup, text);
        }
        replace(primary, text);
        const dir = fs.openSync(directory, 'r');
        try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
        recovering = false;
        return true;
      } catch (error) {
        console.error('Skyvale could not save:', error.message);
        return false;
      }
    }
  };
}

module.exports = { createSaveStore, xdgDirectory };
