const test = require('node:test');
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

function fixture(t) {
  const root = fs.mkdtempSync(join(tmpdir(), 'skyvale-install-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'A player 100%');
  const data = join(home, 'XDG data');
  const portable = join(root, 'portable');
  const id = 'io.skyvale.Skyvale';
  const entry = `applications/${id}.desktop`;
  const icon = size => `icons/hicolor/${size}x${size}/apps/${id}.png`;
  const bin = join(home, '.local/bin/skyvale');
  for (const dir of [home, join(data, 'skyvale'), join(portable, 'resources'), join(portable, 'share/applications')]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(join(portable, 'skyvale'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  fs.writeFileSync(join(portable, 'resources/app.asar'), '');
  fs.copyFileSync(join(__dirname, `${id}.desktop`), join(portable, 'share', entry));
  for (const size of [16, 32, 48, 64, 128, 256, 512]) {
    const file = join(portable, 'share', icon(size));
    fs.mkdirSync(join(file, '..'), { recursive: true });
    fs.writeFileSync(file, 'icon');
  }
  const run = (script, ...args) => spawnSync('bash', [join(__dirname, '../scripts', script), ...args], {
    encoding: 'utf8', env: { PATH: process.env.PATH, HOME: home, XDG_DATA_HOME: data }
  });
  return { run, bin, home, data, portable, entry: join(data, entry), icon: join(data, icon(512)) };
}

test('user install, upgrade and uninstall preserve XDG saves', t => {
  const { run, bin, home, data, portable, entry, icon } = fixture(t);
  const saves = join(data, 'skyvale/saves.json');
  fs.writeFileSync(saves, 'keep me');
  for (let i = 0; i < 2; i++) {
    const result = run('install.sh', portable);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(fs.existsSync(bin));
    assert.equal(fs.readFileSync(icon, 'utf8'), 'icon');
    assert.ok(fs.readFileSync(entry, 'utf8').includes(`Exec="${home.replace('%', '%%')}/.local/opt/skyvale/skyvale"`));
  }
  const result = run('uninstall.sh');
  assert.equal(result.status, 0, result.stderr);
  for (const path of [entry, icon, bin, join(home, '.local/opt/skyvale')]) {
    assert.equal(fs.lstatSync(path, { throwIfNoEntry: false }), undefined);
  }
  assert.equal(fs.readFileSync(saves, 'utf8'), 'keep me');
});

test('install and uninstall do not overwrite an unrelated command', t => {
  const { run, bin, portable } = fixture(t);
  fs.mkdirSync(join(bin, '..'), { recursive: true });
  fs.writeFileSync(bin, 'unrelated');
  assert.notEqual(run('install.sh', portable).status, 0);
  assert.equal(run('uninstall.sh').status, 0);
  assert.equal(fs.readFileSync(bin, 'utf8'), 'unrelated');
});
