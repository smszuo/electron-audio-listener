const fs = require('fs');
const path = require('path');
const { ipcMain } = require('electron');

const MODEL_DIR = path.join(__dirname, 'models', 'vosk-model-small-en-us-0.15');

function modelLooksPresent() {
  const conf = path.join(MODEL_DIR, 'conf', 'model.conf');
  const alt = path.join(MODEL_DIR, 'am', 'final.mdl');
  return fs.existsSync(conf) || fs.existsSync(alt);
}

let voskModel = null;
let recognizer = null;

function loadVosk() {
  return require('vosk');
}

function jsonText(maybeJson) {
  if (typeof maybeJson === 'string') {
    try {
      return JSON.parse(maybeJson).text || '';
    } catch {
      return '';
    }
  }
  return maybeJson && maybeJson.text ? maybeJson.text : '';
}

function jsonPartial(maybeJson) {
  if (typeof maybeJson === 'string') {
    try {
      return JSON.parse(maybeJson).partial || '';
    } catch {
      return '';
    }
  }
  return maybeJson && maybeJson.partial ? maybeJson.partial : '';
}

function registerVoskIpc() {
  ipcMain.handle('vosk:start', async (event) => {
    if (!modelLooksPresent()) {
      return {
        ok: false,
        error: 'Vosk model not found. Run: pnpm run get-model',
      };
    }
    let vosk;
    try {
      vosk = loadVosk();
    } catch (e) {
      return {
        ok: false,
        error: `Could not load vosk: ${e.message}. Try pnpm rebuild:vosk or after an Electron bump: pnpm rebuild:vosk:force`,
      };
    }
    vosk.setLogLevel(-1);
    try {
      if (!voskModel) {
        voskModel = new vosk.Model(MODEL_DIR);
      }
      if (recognizer) {
        try {
          recognizer.free();
        } catch {
          /* ignore */
        }
        recognizer = null;
      }
      if (vosk.Recognizer) {
        recognizer = new vosk.Recognizer({ model: voskModel, sampleRate: 16000 });
      } else if (vosk.KaldiRecognizer) {
        recognizer = new vosk.KaldiRecognizer(voskModel, 16000);
      } else {
        return { ok: false, error: 'Vosk package has no Recognizer / KaldiRecognizer' };
      }
    } catch (e) {
      return { ok: false, error: e.message || String(e) };
    }
    return { ok: true };
  });

  ipcMain.on('vosk:pcm', (event, payload) => {
    if (!recognizer) return;
    const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
    try {
      if (recognizer.acceptWaveform(buf)) {
        const text = jsonText(recognizer.result());
        if (text) event.sender.send('vosk:final', text);
      } else {
        event.sender.send('vosk:partial', jsonPartial(recognizer.partialResult()));
      }
    } catch (e) {
      event.sender.send('vosk:error', e.message || String(e));
    }
  });

  ipcMain.handle('vosk:stop', async (event) => {
    if (recognizer) {
      try {
        const tail = jsonText(recognizer.finalResult());
        if (tail) event.sender.send('vosk:final', tail);
      } catch {
        /* ignore */
      }
      try {
        recognizer.free();
      } catch {
        /* ignore */
      }
      recognizer = null;
    }
    return { ok: true };
  });
}

module.exports = { registerVoskIpc };
