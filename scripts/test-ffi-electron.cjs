'use strict';
console.log('electron ABI', process.versions.modules);
try {
  const ffi = require('ffi-napi');
  const ref = require('ref-napi');
  const path = require('path');
  const soname = path.join(
    require.resolve('vosk/package.json'),
    '..',
    'lib',
    'linux-x86_64',
    'libvosk.so',
  );
  console.log('loading', soname);
  const lib = ffi.Library(soname, {
    vosk_set_log_level: ['void', ['int']],
  });
  console.log('ffi.Library OK');
  require('vosk');
  console.log('require(vosk) OK');
  process.exit(0);
} catch (e) {
  console.error('FAIL', e.message, e.stack);
  process.exit(1);
}
