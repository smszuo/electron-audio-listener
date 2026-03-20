#!/usr/bin/env node
'use strict';

const https = require('https');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const MODEL_URL =
  'https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.tar.gz';
const ROOT = path.join(__dirname, '..');
const MODELS = path.join(ROOT, 'models');
const TGZ = path.join(MODELS, 'vosk-model-small-en-us-0.15.tar.gz');
const EXTRACTED = path.join(MODELS, 'vosk-model-small-en-us-0.15');
const MARKER = path.join(EXTRACTED, 'conf', 'model.conf');

function download(url, dest) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    const get = (u) => {
      https
        .get(u, (res) => {
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            file.close();
            try {
              fs.unlinkSync(dest);
            } catch {
              /* ignore */
            }
            download(res.headers.location, dest).then(resolve).catch(reject);
            return;
          }
          if (res.statusCode !== 200) {
            file.close();
            try {
              fs.unlinkSync(dest);
            } catch {
              /* ignore */
            }
            reject(new Error(`HTTP ${res.statusCode}`));
            return;
          }
          res.pipe(file);
          file.on('finish', () => file.close(resolve));
        })
        .on('error', (err) => {
          file.close();
          try {
            fs.unlinkSync(dest);
          } catch {
            /* ignore */
          }
          reject(err);
        });
    };
    get(url);
  });
}

async function main() {
  fs.mkdirSync(MODELS, { recursive: true });
  if (fs.existsSync(MARKER)) {
    console.log('Model already present:', EXTRACTED);
    return;
  }
  console.log('Downloading', MODEL_URL);
  await download(MODEL_URL, TGZ);
  console.log('Extracting to', MODELS);
  execFileSync('tar', ['-xzf', TGZ, '-C', MODELS], { stdio: 'inherit' });
  fs.unlinkSync(TGZ);
  if (!fs.existsSync(MARKER)) {
    throw new Error('Extracted model missing conf/model.conf — check archive layout.');
  }
  console.log('Done:', EXTRACTED);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
