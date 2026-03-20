#!/usr/bin/env node
'use strict';

/**
 * Vosk is pure JS + ffi-napi/ref-napi. Native .node addons live in those packages,
 * not in "vosk". They must be built for Electron's Node ABI.
 *
 * Default: no `electron-rebuild -f`, so @electron/rebuild skips when `.forge-meta`
 * matches (avoids unnecessary `node-gyp clean`).
 *
 * On FUSE/exFAT, `node-gyp clean` often fails with ENOTEMPTY when `.fuse_hidden*`
 * is left in `build/Release`. We then **rename** `build` → `build.stale.<ts>` and retry
 * (unlink is not required; a fresh `build/` is created).
 *
 * Use `pnpm rebuild:vosk:force` after upgrading Electron or if addons are stale.
 */
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const ffiPkg = path.join(root, 'node_modules', 'ffi-napi', 'package.json');

if (!fs.existsSync(ffiPkg)) {
  console.warn('[rebuild-vosk] ffi-napi not installed — skip.');
  process.exit(0);
}

const force =
  process.argv.includes('--force') || process.env.ELECTRON_REBUILD_FORCE === '1';

const env = { ...process.env };
if (process.platform !== 'win32') {
  env.CXXFLAGS = `${env.CXXFLAGS || ''} -fpermissive`.trim();
}

function quarantineBuildDir(packageName) {
  const pkgJson = require.resolve(`${packageName}/package.json`, { paths: [root] });
  const build = path.join(path.dirname(pkgJson), 'build');
  if (!fs.existsSync(build)) return;
  const stale = `${build}.stale.${Date.now()}`;
  fs.renameSync(build, stale);
  console.warn('[rebuild-vosk] moved aside broken tree:', path.relative(root, stale));
}

function runRebuild(flags) {
  execSync(`pnpm exec electron-rebuild ${flags.join(' ')}`, {
    stdio: 'inherit',
    cwd: root,
    env,
  });
}

const flags = ['--build-from-source', '-w', 'ffi-napi,ref-napi'];
if (force) flags.unshift('-f');

function tryRebuildWithQuarantineRetry() {
  try {
    runRebuild(flags);
    return;
  } catch {
    console.warn(
      '[rebuild-vosk] rebuild failed (often ENOTEMPTY / FUSE); quarantining build dirs and retrying…',
    );
  }
  try {
    quarantineBuildDir('ffi-napi');
    quarantineBuildDir('ref-napi');
    runRebuild(flags);
  } catch {
    console.warn(
      '[rebuild-vosk] electron-rebuild failed after retry. Close Electron/IDE, delete node_modules/**/build.stale.*, then: pnpm rebuild:vosk',
    );
    process.exit(0);
  }
}

tryRebuildWithQuarantineRetry();
