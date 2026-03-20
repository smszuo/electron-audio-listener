#!/usr/bin/env node
'use strict';

/**
 * Patches get-uv-event-loop-napi.h so ffi-napi builds against current Node
 * (function pointer const-qualifier mismatch on napi_get_uv_event_loop).
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = path.join(__dirname, '..');

const OLD_BLOCK = `#else
  napi_get_uv_event_loop__ = &napi_get_uv_event_loop;
#endif`;

const NEW_BLOCK = `#else
  memcpy(
    reinterpret_cast<void*>(&napi_get_uv_event_loop__),
    reinterpret_cast<const void*>(&napi_get_uv_event_loop),
    sizeof(napi_get_uv_event_loop__));
#endif`;

function findHeaders() {
  try {
    const out = execSync(
      'find node_modules -path "*/get-uv-event-loop-napi.h" -type f 2>/dev/null',
      { cwd: root, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 },
    );
    return out
      .trim()
      .split('\n')
      .map((l) => path.join(root, l.trim()))
      .filter(Boolean);
  } catch {
    return [];
  }
}

for (const file of findHeaders()) {
  let s = fs.readFileSync(file, 'utf8');
  if (!s.includes(OLD_BLOCK.trim())) continue;
  if (s.includes('memcpy(') && s.includes('napi_get_uv_event_loop__')) continue;
  if (!s.includes('#include <cstring>')) {
    s = s.replace('#include <node_api.h>', '#include <node_api.h>\n#include <cstring>');
  }
  s = s.replace(OLD_BLOCK, NEW_BLOCK);
  fs.writeFileSync(file, s);
  console.log('[patch-ffi-deps] Patched', path.relative(root, file));
}
