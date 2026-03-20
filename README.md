# electron-audio-listener

[Electron](https://www.electronjs.org/) app that:

- Captures **microphone** and **system audio output** (loopback) and shows **level meters**.
- **Offline speech-to-text** on the mic stream using **[Vosk](https://alphacephei.com/vosk/)** (bundled English small model after download).

Audio is **not** saved to disk.

This project uses **pnpm** only (see `packageManager` in `package.json`).

## Setup

```bash
pnpm install
```

What `pnpm install` does here:

1. Installs dependencies. **`vosk`** pulls in **`ffi-napi`** / **`ref-napi`**; those are **overridden** to **[`@breush/ffi-napi`](https://www.npmjs.com/package/@breush/ffi-napi)** and **[`@breush/ref-napi`](https://www.npmjs.com/package/@breush/ref-napi)** so Vosk works on **Electron 21+** (stock `ffi-napi` / `ref-napi` hit V8 “external buffers” / prebuild ABI issues). **`@breush/*`** and **`vosk`** are in `pnpm.neverBuiltDependencies` so default install scripts do not compile until postinstall.
2. **postinstall** runs [`scripts/patch-ffi-deps.cjs`](scripts/patch-ffi-deps.cjs) (patches `get-uv-event-loop-napi.h` for current Node N-API), then **[`scripts/rebuild-vosk.cjs`](scripts/rebuild-vosk.cjs)** which runs **`electron-rebuild --build-from-source`** for **`ffi-napi` and `ref-napi`** **without** **`-f`**: if **`build/Release/.forge-meta`** already matches this Electron ABI, rebuild is **skipped** (no `node-gyp clean` — important on **FUSE** / exFAT where clean often hits **`ENOTEMPTY`** / **`.fuse_hidden*`**). First clone or a new ABI still does a full compile once.

If addons are stale (e.g. after bumping **Electron**), run **`pnpm rebuild:vosk:force`** (`electron-rebuild -f`). If a rebuild fails, postinstall **renames** stuck **`build`** trees to **`build.stale.<timestamp>`** and retries once (works around FUSE **`ENOTEMPTY`**). You can delete **`node_modules/**/build.stale.*`** anytime.

Manual equivalent:

```bash
node scripts/patch-ffi-deps.cjs
pnpm exec electron-rebuild --build-from-source -w ffi-napi,ref-napi
# or after Electron upgrade:
pnpm exec electron-rebuild -f --build-from-source -w ffi-napi,ref-napi
```

There is a **pnpm override** for **`node-addon-api@8.3.0`** so `@breush/ffi-napi` compiles against **current Electron** headers (the fork still declares an older range). Use **Node 18+**; if native build still fails, try **Node 18 LTS** for `pnpm install`.

Download the Vosk model (once, ~40 MB):

```bash
pnpm run get-model
```

Requires `tar` (macOS/Linux; Windows 10+ includes `tar`).

## Run

```bash
pnpm start
```

## Usage

1. **Start microphone** (or click **Start Vosk**, which starts the mic if needed).
2. **Start Vosk** — speak in English; partial and final text appear in the Vosk panel.
3. System output meter: **Start system output** and grant screen capture when prompted.

## Permissions

- **Microphone** — mic meter and Vosk.
- **Screen capture** — system output loopback.

### Platform notes

- **macOS:** Microphone + Screen Recording if prompted.
- **Windows:** Loopback can fail with multiple default playback devices.
- **Linux:** PipeWire/Pulse + portal; Vosk needs a successful `pnpm install` / native rebuild (`build-essential`, `python3` for `node-gyp` if needed).

## Project layout

- `main.js` — window, display-media handler, preload path.
- `preload.js` — IPC bridge for Vosk.
- `vosk-ipc.js` — Vosk model + recognizer in the main process.
- `scripts/fetch-vosk-model.cjs` — download English small model into `models/`.
- `renderer/` — UI, Web Audio meters, mic PCM → main for Vosk.

## License

MIT
