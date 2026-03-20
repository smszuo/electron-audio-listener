const { app, BrowserWindow, session, desktopCapturer } = require('electron');
const path = require('path');
const { registerVoskIpc } = require('./vosk-ipc');

registerVoskIpc();

function setupDisplayMediaHandler() {
  session.defaultSession.setDisplayMediaRequestHandler((_request, callback) => {
    desktopCapturer
      .getSources({ types: ['screen'] })
      .then((sources) => {
        try {
          if (!sources.length) {
            callback({});
            return;
          }
          callback({ video: sources[0], audio: 'loopback' });
        } catch {
          callback({});
        }
      })
      .catch(() => {
        try {
          callback({});
        } catch {
          /* ignore */
        }
      });
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 920,
    height: 820,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  setupDisplayMediaHandler();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
