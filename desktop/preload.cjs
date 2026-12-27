const { contextBridge, ipcRenderer } = require('electron');

let beforeClose;
contextBridge.exposeInMainWorld('skyvaleDesktop', {
  read: () => ipcRenderer.sendSync('skyvale:read'),
  backup: () => ipcRenderer.sendSync('skyvale:backup'),
  write: text => typeof text === 'string' && ipcRenderer.sendSync('skyvale:write', text),
  toggleFullscreen: () => ipcRenderer.send('skyvale:toggle'),
  quit: () => ipcRenderer.send('skyvale:quit'),
  onBeforeClose(callback) {
    if (typeof callback === 'function') beforeClose = callback;
  },
  onFullscreenChange(callback) {
    if (typeof callback !== 'function') return;
    const listener = (_event, fullscreen) => callback(fullscreen);
    ipcRenderer.on('skyvale:fullscreen', listener);
    return () => ipcRenderer.removeListener('skyvale:fullscreen', listener);
  }
});

ipcRenderer.on('skyvale:blur', () => {
  if (document.pointerLockElement) document.exitPointerLock();
});
ipcRenderer.on('skyvale:before-close', (_event, id) => {
  let saved = false;
  try {
    saved = beforeClose?.() !== false;
  } catch (error) {
    console.error('Skyvale could not save before closing:', error);
  }
  ipcRenderer.send('skyvale:close-result', id, saved);
});
