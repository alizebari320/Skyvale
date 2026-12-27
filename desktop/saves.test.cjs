const test = require('node:test');
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { homedir, tmpdir } = require('node:os');
const fs = require('node:fs');
const { createSaveStore, xdgDirectory } = require('./saves.cjs');

const empty = JSON.stringify({ schema: 2, settings: {}, active: null, worlds: [] });
const first = JSON.stringify({ schema: 2, settings: {}, active: 'a', worlds: [{ id: 'a', name: '🌄' }] });
const second = first.replace('🌄', 'Valley');

function fixture(t) {
  const dir = fs.mkdtempSync(join(tmpdir(), 'skyvale-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'saves.json');
  return { store: createSaveStore(dir), dir, file, backup: `${file}.bak` };
}

test('uses absolute XDG paths and ignores relative overrides', t => {
  const key = 'SKYVALE_TEST_DATA';
  t.after(() => { delete process.env[key]; });
  process.env[key] = '/tmp/xdg';
  assert.equal(xdgDirectory(key, '.local/share'), '/tmp/xdg/skyvale');
  process.env[key] = 'relative';
  assert.equal(xdgDirectory(key, '.local/share'), join(homedir(), '.local/share/skyvale'));
});

test('round-trips across restarts with private files and a previous distinct snapshot', t => {
  const { store, dir, file, backup } = fixture(t);
  assert.equal(store.read(), null);
  assert.ok(store.write(first));
  assert.equal(createSaveStore(dir).read(), first);
  assert.equal(fs.readFileSync(backup, 'utf8'), first);
  assert.ok(store.write(second));
  assert.ok(store.write(second));
  assert.equal(store.read(), second);
  assert.equal(fs.readFileSync(backup, 'utf8'), first);
  for (const path of [file, backup]) assert.equal(fs.statSync(path).mode & 0o777, 0o600);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['saves.json', 'saves.json.bak']);
});

test('rejects invalid envelopes, recovers from corruption, and retains the backup during repair', t => {
  const { store, file, backup } = fixture(t);
  assert.ok(store.write(empty));
  for (const bad of [null, {}, '', '{', 'null', '[]', '{}', ...[
    { schema: 1 }, { settings: null }, { settings: [] }, { worlds: {} }, { active: 3 }, { active: undefined }
  ].map(change => JSON.stringify({ ...JSON.parse(empty), ...change }))]) {
    assert.equal(store.write(bad), false);
    fs.writeFileSync(file, String(bad));
    assert.equal(store.read(), empty);
  }
  assert.ok(store.write(first));
  assert.equal(fs.readFileSync(backup, 'utf8'), empty);
  fs.truncateSync(file, 64 * 1024 * 1024 + 1);
  assert.equal(store.read(), empty);
  fs.unlinkSync(file);
  assert.equal(store.read(), empty);
  fs.writeFileSync(backup, 'bad');
  assert.equal(store.read(), '');
  fs.writeFileSync(file, 'damaged');
  assert.equal(store.read(), '');
  assert.equal(store.write(empty), false);
  assert.equal(fs.readFileSync(file, 'utf8'), 'damaged');
  assert.equal(fs.readFileSync(backup, 'utf8'), 'bad');
});

test('renderer fallback does not rotate a damaged world into a healthy backup', t => {
  const { store, file, backup } = fixture(t);
  assert.ok(store.write(first));
  const damaged = JSON.stringify({ ...JSON.parse(first), worlds: [false] });
  fs.writeFileSync(file, damaged);
  assert.equal(store.read(), damaged);
  assert.equal(store.backup(), first);
  assert.ok(store.write(second));
  assert.equal(store.read(), second);
  assert.equal(fs.readFileSync(backup, 'utf8'), first);
  assert.ok(store.write(empty));
  assert.equal(fs.readFileSync(backup, 'utf8'), second);
});

test('failed backup replacement leaves the primary intact and removes staging files', t => {
  const { store, dir, backup } = fixture(t);
  assert.ok(store.write(first));
  fs.unlinkSync(backup);
  fs.mkdirSync(backup);
  const errors = t.mock.method(console, 'error', () => {});
  assert.equal(store.write(second), false);
  assert.equal(errors.mock.callCount(), 1);
  assert.equal(store.read(), first);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['saves.json', 'saves.json.bak']);
});
