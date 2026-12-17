# Csound Web Editor

A fast, browser-based code editor for [Csound](https://csound.com/), with built-in examples, widget controls, an output console, MIDI support and optional saved files in your browser. Csound 7 runs locally as WebAssembly in an AudioWorklet — nothing is installed, nothing is sent to a server.

**Live demo:** [ervolb.github.io/csound-web-editor](https://ervolb.github.io/csound-web-editor/)

The standalone demo is also an embeddable web component: `<csound-web-editor>`.

## Features

- **CodeMirror 6 editor** with Csound syntax highlighting, opcode and `@WIDGET`/`@INSTRUMENT` completion, opcode hover docs, search, bracket matching and lint-style diagnostics from Csound's log.
- **Play / Stop** (`Ctrl/⌘ + Enter`) with a shared Csound engine that downloads the pinned official WASM build once, at idle time when possible.
- **Widget board** generated from `@WIDGET` comments in the CSD: knobs, sliders, buttons, toggles, checkboxes, dropdowns, XY pads, meters, labels and an on-screen MIDI keyboard.
- **10 ready-to-run examples**, all validated by compiling and running them headlessly in CI.
- **Explicit browser file saving**: Save a named `.csd` to `localStorage`, open it later from the saved files list, import/export `.csd` files from/to disk, and delete saved files. There is no autosave and nothing leaves the browser.
- **Web component** `<csound-web-editor>` with Shadow DOM style isolation, optional initial `src` and opt-in storage namespace.
- **Fast startup**: the editor is a lazy chunk, the WASM is fetched separately, and the demo has no framework beyond React + CodeMirror.

## Quick start

Requires Node 20.19 or newer.

```bash
npm install
npm run dev          # local development server
npm run build        # demo (demo-dist/) + package library (dist/)
npm run check        # example validation + typecheck + unit tests
npm run test:e2e     # Playwright browser tests (after build)
```

Other scripts:

- `npm run check:examples` — compiles and runs every `examples/*.csd` with the real Csound WASM (cached in `.cache/`, never committed), checking metadata, widgets, finite output and non-silence.
- `npm run build:demo` — production static site in `demo-dist/`, served with a relative base so it works at any sub-path (e.g. GitHub Pages `/csound-web-editor/`).
- `npm run build:lib` — ESM library in `dist/` with types, `style.css`, the emitted `csound-worklet.js` asset and a lazy editor chunk.
- `npm run check:consumer` — packs the library, builds a small Vite consumer under a nested base path and verifies playback, one WASM request, the emitted worklet and lazy chunk separation (after `npm run build:lib`).

## Using the library

The package is published as a build artifact attached to GitHub Releases (and can be published to npm later without code changes). Install a release tarball or use the repo directly:

```bash
npm install https://github.com/ervoLB/csound-web-editor/releases/download/v0.2.0/csound-web-editor-0.2.0.tgz
```

### `<csound-player>` (portfolio-style player)

Reuses the same editor, engine, widget board and player chrome as the standalone demo:

```ts
import 'csound-web-editor/style.css';
import { defineCsoundPlayer, warmUpEngine } from 'csound-web-editor';

defineCsoundPlayer();
warmUpEngine();
```

```html
<csound-player src="synth.csd" board="right" editor="open"></csound-player>
```

If you serve this package in a Vite dev server, add `optimizeDeps: { exclude: ['csound-web-editor'] }` to the consumer's Vite config so the emitted worklet file is resolved next to the package's `dist/` directory instead of the pre-bundled dependency cache.

The element accepts `src`, `board` (`right` | `bottom` | `hidden`), `editor` (`open` | `collapsed` | `hidden`), `chrome` (`full` | `minimal`), `controls` (`graphic` | `text`) and `title-text`. Methods: `load(url | { code, title })`, `play()`, `stop()`, `run()`. Events: `cp-ready`, `cp-state`, `cp-error`, `cp-ended`. You can also mount with `createPlayer(container, props)` or render `<PlayerShell>`.

The Node-safe entry for build checks and tests:

```ts
import { CsoundCore, prepareCsd, parseInstrument, parseWidgets, detectMidi } from 'csound-web-editor/node';
```

### `<csound-web-editor>` (full editor workspace as a web component)

```ts
import 'csound-web-editor/style.css';
import { defineCsoundWebEditor } from 'csound-web-editor/web-component';

defineCsoundWebEditor();
```

```html
<csound-web-editor
  src="https://example.com/instrument.csd"
  storage-namespace="my-app"
></csound-web-editor>
```

- `src` — optional CSD URL loaded on mount. Loading does not take over the shared audio engine until the user presses Play, so it does not stop another player on the page.
- `storage-namespace` — optional namespace that enables Save and the Saved files list in `localStorage`. Without it, the component has no browser file saving (recommended for third-party embeds). Theme preference is also stored only when a namespace is given.
- The component renders inside a Shadow DOM with the same styles as the light-DOM player; its default height is `100vh` (override with CSS on the element if needed).
- Call `defineCsoundWebEditor()` explicitly (there is no automatic registration on import).

## Browser file saving

The standalone demo uses the namespace `cswe`; its saved files are stored under `cswe:files:v1` as a versioned envelope:

```json
{ "version": 1, "files": [{ "id": "…", "name": "my.csd", "code": "…", "createdAt": 0, "updatedAt": 0 }] }
```

Saving is explicit (Save button or `Ctrl/⌘ + S`). Editing alone never writes to storage. When an example or imported file is saved the first time, a name is requested; saving an already-named file overwrites it. Switching examples/files while there are unsaved edits asks for confirmation. Loading another document clears the editor undo history so Undo cannot restore text from the previous file.

## Adding examples

Examples live in `examples/*.csd` and are registered in `src/examples/index.ts` (raw imports). Each example must:

- be a valid CSD with `<CsoundSynthesizer>`, `<CsInstruments>` and `<CsScore>`;
- use `@INSTRUMENT` metadata (`;<@INSTRUMENT: {name: "…"; description: "…"; tags: "…"}>`);
- use only widgets supported by this project: `knob`, `slider`, `label`, `button`, `checkbox`, `toggle`, `dropdown`, `xypad`, `meter`, `midi_keyboard`, written as `@WIDGET` comments (see existing examples);
- compile and produce finite, non-silent audio. Run `npm run check:examples` to validate all of them with the official Csound WASM.

Widgets and `@INSTRUMENT` are plain comments, so every example remains a normal Csound file that runs in any Csound host.

## What works in the browser

The player decides audio output, sample rate and device options so a CSD behaves consistently in the browser:

- `<CsOptions>` are filtered: message level/macros and a few safe flags are kept (and listed in the Output panel when dropped); audio/MIDI device choices are overridden. Line numbers in errors still match the editor.
- Sample rate is forced to the sound card's rate, output is scaled by `0dbfs` and limited to full scale; NaN/Infinity become silence.
- `#include`, reading external files, audio input (`inch`) and plugin opcodes are not available in browser v1. MIDI input works for instruments that use it (on-screen keyboard, computer keyboard and Web MIDI).
- **Audio input sources** (microphone, audio file, synthetic noise/sine/impulse/step/sweep) are planned as a follow-up; the current engine has no audio input path. MIDI is supported today.

## Project layout

```
index.html                 standalone demo page (mounts <csound-web-editor>)
examples/*.csd             validated example programs
src/
  app/                     standalone workspace UI (header, sidebar, toolbar, dialogs, styles)
  examples/                example metadata/raw imports + starter CSD
  storage/files.ts         localStorage saved-file store
  web-component.ts         <csound-web-editor> custom element
  player/                  shared player runtime used by the library and the standalone app
    editor/                CodeMirror 6 editor, Csound language, completions, opcode catalogue
    engine/                Csound WASM engine, AudioWorklet core, options, MIDI detection
    meta/                  @INSTRUMENT / @WIDGET parsers and types
    widgets/               widget components and channel runtime
    ui/                    PlayerShell, console, widget board, preferences
    styles/                CSS custom properties and layered styles
  index.ts                 browser library entry (<csound-player>, createPlayer, engine, parser)
  node.ts                  Node-safe entry for CSD validation/checks/tests
scripts/                   wasm fetcher and example validator
tests/                     Vitest unit tests and Playwright e2e tests
.github/workflows/         CI, GitHub Pages deployment and release packaging
```

The shared player code is also consumed by the [Csound portfolio](https://github.com/ervoLB/csound-portfolio) repository, so both projects use one editor/runtime.

## Csound version

The official `@csound/wasm-bin` build is loaded from unpkg at runtime, pinned in `src/player/engine/csoundRelease.json` (currently Csound 7.0.0). To update, change the version/URL/byte count there and run `npm run fetch-wasm` / tests. The WASM is never bundled into this repository.

## Licence and credits

MIT © the csound web editor authors. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for Csound (LGPL-2.1, downloaded at runtime), Csound reference manual data (opcode catalogue) and npm packages.
