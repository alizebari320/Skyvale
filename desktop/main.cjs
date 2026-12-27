const { app, BrowserWindow, Menu, dialog, protocol, screen, session } = require('electron');
const { createHash } = require('node:crypto');
const { mkdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createSaveStore, xdgDirectory } = require('./saves.cjs');
const { desktopName, productName } = require('../package.json');

const ORIGIN = 'skyvale://game';
const PAGE = `${ORIGIN}/index.html`;
const store = createSaveStore();
let win;

app.setName(productName);
app.setDesktopName(desktopName); // XDG application ID on Wayland and WM_CLASS on X11
app.enableSandbox();
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
protocol.registerSchemesAsPrivileged([
  { scheme: 'skyvale', privileges: { standard: true, secure: true } }
]);

// Keep Chromium caches and the single-instance lock independent of saved worlds.
for (const [key, path] of [
  ['userData', xdgDirectory('XDG_CONFIG_HOME', '.config')],
  ['sessionData', xdgDirectory('XDG_CACHE_HOME', '.cache')]
]) {
  mkdirSync(path, { recursive: true, mode: 0o700 });
  app.setPath(key, path);
}

function serveGame() {
  const html = readFileSync(join(__dirname, '../index.html'), 'utf8').replace(/\r\n?/g, '\n');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  if (!script) throw new Error('Skyvale game bundle is missing. Run npm run build.');
  const hash = createHash('sha256').update(script).digest('base64');
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': `default-src 'none'; script-src 'sha256-${hash}'; ` +
      "style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
  };
  protocol.handle('skyvale', request => request.url === PAGE && request.method === 'GET'
    ? new Response(html, { headers }) : new Response(null, { status: 404 }));

  const ses = session.defaultSession;
  ses.webRequest.onBeforeRequest(({ url }, done) => {
    done({ cancel: url !== PAGE && !url.startsWith('data:') && !url.startsWith(`blob:${ORIGIN}/`) });
  });
  const canLock = (contents, permission) => permission === 'pointerLock' &&
    contents === win?.webContents && contents.getURL() === PAGE;
  ses.setPermissionCheckHandler(canLock);
  ses.setPermissionRequestHandler((contents, permission, done) => done(canLock(contents, permission)));
  ses.on('will-download', (event, item, contents) => {
    if (contents !== win?.webContents || !item.hasUserGesture() || item.getInitiatorOrigin() !== ORIGIN ||
        item.getMimeType() !== 'application/json' ||
        !item.getURL().startsWith(`blob:${ORIGIN}/`) || !/\.json$/i.test(item.getFilename())) {
      event.preventDefault();
      return;
    }
    item.setSaveDialogOptions({ title: 'Export Skyvale save', filters: [{ name: 'JSON', extensions: ['json'] }] });
  });
}

function bindWindow(window) {
  const contents = window.webContents;
  const trusted = ({ senderFrame }) => senderFrame && senderFrame === contents.mainFrame &&
    senderFrame.origin === ORIGIN && senderFrame.url === PAGE;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-frame-navigate', event => {
    // The world switcher reloads the bundle to release the previous WebGL context.
    if (!event.isMainFrame || event.url !== PAGE) event.preventDefault();
  });
  window.on('page-title-updated', event => event.preventDefault());
  window.on('blur', () => contents.send('skyvale:blur'));

  const toggle = () => window.setFullScreen(!window.isFullScreen());
  contents.on('before-input-event', (event, input) => {
    if (input.key !== 'F11') return;
    event.preventDefault();
    if (input.type === 'keyDown' && !input.isAutoRepeat) toggle();
  });
  window.on('enter-full-screen', () => contents.send('skyvale:fullscreen', true));
  window.on('leave-full-screen', () => contents.send('skyvale:fullscreen', false));

  contents.ipc.on('skyvale:read', event => { event.returnValue = trusted(event) ? store.read() : null; });
  contents.ipc.on('skyvale:backup', event => { event.returnValue = trusted(event) ? store.backup() : null; });
  contents.ipc.on('skyvale:write', (event, text) => { event.returnValue = !!trusted(event) && store.write(text); });
  contents.ipc.on('skyvale:toggle', event => { if (trusted(event)) toggle(); });
  contents.ipc.on('skyvale:quit', event => { if (trusted(event)) window.close(); });

  // Alt+F4, the window manager, and Save & Quit all wait for the same synchronous
  // renderer save. Never silently discard progress if a write fails or stalls.
  let attempt = 0;
  let pending = null;
  async function finishClose(saved) {
    clearTimeout(pending);
    attempt++; // Ignore a late reply while the confirmation dialog is visible.
    if (!saved) {
      const { response } = await dialog.showMessageBox(window, {
        type: 'warning', title: productName, message: 'Skyvale could not confirm your save.',
        detail: 'Quitting now may lose your latest changes.',
        buttons: ['Keep playing', 'Quit without saving'], defaultId: 0, cancelId: 0
      });
      if (response === 0) {
        pending = null;
        return;
      }
    }
    if (!window.isDestroyed()) window.destroy();
  }
  window.on('close', event => {
    if (contents.isDestroyed() || contents.isCrashed() || contents.getURL() !== PAGE) return;
    event.preventDefault();
    if (pending) return;
    pending = setTimeout(() => finishClose(false), 10_000);
    contents.send('skyvale:before-close', ++attempt);
  });
  contents.ipc.on('skyvale:close-result', (event, id, saved) => {
    if (trusted(event) && pending && id === attempt) finishClose(saved === true);
  });
  window.once('closed', () => { clearTimeout(pending); win = null; });
}

async function start() {
  Menu.setApplicationMenu(null);
  serveGame();
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    title: productName, icon: join(__dirname, 'assets/skyvale.png'),
    width: Math.min(1280, width), height: Math.min(800, height),
    minWidth: Math.min(800, width), minHeight: Math.min(500, height),
    backgroundColor: '#193246', show: false, autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true,
      nodeIntegration: false, webSecurity: true, webviewTag: false, devTools: !app.isPackaged
    }
  });
  bindWindow(win);
  win.once('ready-to-show', () => win.show());
  await win.loadURL(PAGE);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => app.quit());
  app.whenReady().then(start).catch(error => {
    dialog.showErrorBox('Skyvale could not start', error.message);
    app.exit(1);
  });
}
