import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync,
  renameSync, rmSync, statSync, symlinkSync, writeFileSync
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { createPackage } from '@electron/asar';
import { flipFuses, FuseVersion, FuseV1Options } from '@electron/fuses';
import electron from 'electron';
import manifest from '../package.json' with { type: 'json' };

if (process.platform !== 'linux' || process.arch !== 'x64') throw new Error('Build on x86-64 Linux.');
process.chdir(resolve(import.meta.dirname, '..'));
process.umask(0o022);
const { name, productName, desktopName, version, main } = manifest;
const id = basename(desktopName, '.desktop');
const dist = resolve('dist');
const portable = join(dist, 'linux-unpacked');
const archive = `Skyvale-${version}-linux-x64.tar.xz`;
const image = `Skyvale-${version}-x86_64.AppImage`;
const deb = `skyvale_${version}_amd64.deb`;
const epoch = process.env.SOURCE_DATE_EPOCH || '1735689600';
const env = { ...process.env, SOURCE_DATE_EPOCH: epoch, DPKG_DEB_THREADS_MAX: '2' };
const hash = data => createHash('sha256').update(data).digest('hex');
const mkdir = path => mkdirSync(path, { recursive: true });
const copy = (src, dest) => { mkdir(dirname(dest)); copyFileSync(src, dest); };
mkdir(dist);
const stage = mkdtempSync(join(dist, '.skyvale-'));

async function buildPortable() {
  const bundle = join(stage, 'bundle');
  for (const file of [main, 'desktop/preload.cjs', 'desktop/saves.cjs', 'desktop/assets/skyvale.png', 'index.html']) {
    copy(file, join(bundle, file));
  }
  writeFileSync(join(bundle, 'package.json'), JSON.stringify({ name, productName, desktopName, version, main }));

  const dir = join(stage, 'portable');
  cpSync(dirname(electron), dir, { recursive: true, filter: path => basename(path) !== 'default_app.asar' });
  const executable = join(dir, name);
  renameSync(join(dir, 'electron'), executable);
  await createPackage(bundle, join(dir, 'resources/app.asar'));
  await flipFuses(executable, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
    [FuseV1Options.GrantFileProtocolExtraPrivileges]: false
  });

  for (const file of ['install.sh', 'uninstall.sh', 'linux-paths.sh']) copy(`scripts/${file}`, join(dir, file));
  copy(`desktop/${desktopName}`, join(dir, 'share/applications', desktopName));
  for (const size of [16, 32, 48, 64, 128, 256, 512]) {
    const png = `desktop/assets/${size === 512 ? 'skyvale' : size}.png`;
    const bytes = readFileSync(png);
    if (bytes.readUInt32BE(16) !== size || bytes.readUInt32BE(20) !== size) throw new Error(`Wrong icon size: ${png}`);
    copy(png, join(dir, `share/icons/hicolor/${size}x${size}/apps/${id}.png`));
  }
  rmSync(portable, { recursive: true, force: true });
  renameSync(dir, portable);
  console.log(`Portable build: ${portable}/skyvale`);
}

// Pin both upstream releases: appimagetool otherwise downloads a moving runtime.
// The cache is project-local and verified on every build, including offline ones.
async function tool(path, expected) {
  const cached = resolve('.cache/linux', `${basename(path)}-${expected.slice(0, 12)}`);
  if (!existsSync(cached) || hash(readFileSync(cached)) !== expected) {
    console.log(`Fetching ${path}`);
    const url = `https://github.com/AppImage/${path}`;
    let bytes;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(600_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      bytes = Buffer.from(await response.arrayBuffer());
    } catch (error) {
      throw new Error(`Could not download ${url}: ${error.message}`, { cause: error });
    }
    if (hash(bytes) !== expected) throw new Error(`Checksum mismatch: ${path}`);
    mkdir(dirname(cached));
    writeFileSync(cached, bytes);
  }
  chmodSync(cached, 0o755);
  return cached;
}

async function buildPackages() {
  const [appimagetool, runtime] = await Promise.all([
    tool('appimagetool/releases/download/1.9.1/appimagetool-x86_64.AppImage',
      'ed4ce84f0d9caff66f50bcca6ff6f35aae54ce8135408b3fa33abfc3cb384eb0'),
    tool('type2-runtime/releases/download/20251108/runtime-x86_64',
      '2fca8b443c92510f1483a883f60061ad09b46b978b2631c807cd873a47ec260d')
  ]);
  // The same /usr tree is used for the AppImage and the Debian package.
  const root = join(stage, 'AppDir');
  const lib = join(root, 'usr/lib/skyvale');
  cpSync(portable, lib, { recursive: true, filter: path => !path.endsWith('.sh') && basename(path) !== 'share' });
  cpSync(join(portable, 'share'), join(root, 'usr/share'), { recursive: true });
  mkdir(join(root, 'usr/bin'));
  symlinkSync('../lib/skyvale/skyvale', join(root, 'usr/bin/skyvale'));
  symlinkSync('usr/lib/skyvale/skyvale', join(root, 'AppRun'));
  copy(`desktop/${desktopName}`, join(root, desktopName));
  copy('desktop/assets/skyvale.png', join(root, `${id}.png`));
  symlinkSync(`${id}.png`, join(root, '.DirIcon'));
  execFileSync(appimagetool, [
    '--appimage-extract-and-run', '--no-appstream', '--runtime-file', runtime,
    '--mksquashfs-opt=-processors', '--mksquashfs-opt=2', root, join(stage, image)
  ], { env: { ...env, ARCH: 'x86_64', VERSION: version }, stdio: 'inherit' });
  chmodSync(join(stage, image), 0o755);

  const debRoot = join(stage, 'deb');
  mkdir(join(debRoot, 'DEBIAN'));
  renameSync(join(root, 'usr'), join(debRoot, 'usr'));
  // Only the system package supports the Chromium sandbox helper on distributions
  // that restrict unprivileged user namespaces. Portable builds use namespaces.
  chmodSync(join(debRoot, 'usr/lib/skyvale/chrome-sandbox'), 0o4755);
  const size = execFileSync('du', ['-sk', debRoot], { encoding: 'utf8' }).split(/\s/)[0];
  writeFileSync(join(debRoot, 'DEBIAN/control'), `Package: skyvale
Version: ${version}
Architecture: amd64
Section: games
Priority: optional
Maintainer: Skyvale contributors <skyvale@users.noreply.github.com>
Installed-Size: ${size}
Depends: libc6 (>= 2.28), libgtk-3-0 | libgtk-3-0t64, libasound2 | libasound2t64, libnss3, libnspr4, libcups2 | libcups2t64, libgbm1, libxkbcommon0, libx11-6, libxcomposite1, libxdamage1, libxext6, libxfixes3, libxrandr2, libxcb1, libudev1, libdbus-1-3, libatspi2.0-0 | libatspi2.0-0t64
Description: Skyvale voxel sandbox adventure
 ${manifest.description}
 Play offline in Adventure or Creative mode with local world saves.
`);
  execFileSync('dpkg-deb', ['--root-owner-group', '-Zxz', '-z3', '--build', debRoot, join(stage, deb)],
    { env, stdio: 'inherit' });
  execFileSync('tar', ['--sort=name', `--mtime=@${epoch}`, '--owner=0', '--group=0', '--numeric-owner',
    '--transform=s,^linux-unpacked,Skyvale,', '-cJf', join(stage, archive), '-C', dist, 'linux-unpacked'],
    { env: { ...env, XZ_OPT: '-T2 -3' }, stdio: 'inherit' });

  const sums = [image, deb, archive].map(file => {
    const path = join(stage, file);
    console.log(`${file}: ${(statSync(path).size / 1048576).toFixed(1)} MiB`);
    const digest = hash(readFileSync(path));
    renameSync(path, join(dist, file));
    return `${digest}  ${file}\n`;
  });
  writeFileSync(join(dist, 'SHA256SUMS'), sums.join(''));
  console.log('Release checksums: dist/SHA256SUMS');
}

try {
  await buildPortable();
  if (!process.argv.includes('--dir')) await buildPackages();
} finally {
  rmSync(stage, { recursive: true, force: true });
}
