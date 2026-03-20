const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('voskSTT', {
  start: () => ipcRenderer.invoke('vosk:start'),
  stop: () => ipcRenderer.invoke('vosk:stop'),
  sendPcmInt16: (int16Array) => {
    const buf = Buffer.from(int16Array.buffer, int16Array.byteOffset, int16Array.byteLength);
    ipcRenderer.send('vosk:pcm', buf);
  },
  onPartial: (fn) => {
    ipcRenderer.on('vosk:partial', (_e, text) => fn(text));
  },
  onFinal: (fn) => {
    ipcRenderer.on('vosk:final', (_e, text) => fn(text));
  },
  onError: (fn) => {
    ipcRenderer.on('vosk:error', (_e, msg) => fn(msg));
  },
  removeListeners: () => {
    ipcRenderer.removeAllListeners('vosk:partial');
    ipcRenderer.removeAllListeners('vosk:final');
    ipcRenderer.removeAllListeners('vosk:error');
  },
});
