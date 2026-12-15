# Architecture

Pen and Paper is an Electron desktop app (Windows first) for writing a book and keeping notes about it.
It is **local-first**: a book is a plain folder of JSON files on the user's disk. There is no server, account
or database. The only network calls are optional: LanguageTool (grammar), Claude or Ollama (AI reader).

## Stack

| Layer | Technology |
| --- | --- |
| Shell | Electron (main process + sandboxed renderer) |
| UI | React 19, TypeScript (strict), plain CSS with custom properties |
| Fonts | Inter and Newsreader (variable), bundled from `@fontsource-variable/*`, no network (see `design.md`) |
| Editor | TipTap 3 (ProseMirror), with our own plugins for spelling, grammar and search |
| State | zustand stores (no Redux, no React context for app state) |
| Spelling | nspell (Hunspell) in a Web Worker, dictionaries from the `dictionary-*` npm packages |
| AI | `@anthropic-ai/sdk` (Claude, structured output via zod) or Ollama over HTTP |
| Validation | zod (AI output only) |
| Build | Vite (renderer), esbuild (main + preload), electron-builder (NSIS installer) |
| Tests | Vitest (unit), Playwright driving Electron (end-to-end smoke test) |

All packages are `devDependencies` on purpose: everything is bundled, so the installer only ships `dist/`,
`dist-electron/` and the dictionaries (see `build.files` and `build.extraResources` in `package.json`).

## Repository layout

```
electron/                 Main process (Node). Only code that touches the disk, the OS or the network.
  main.ts                 Window, IPC handlers, settings file, Claude key, dialogs, LanguageTool proxy
  preload.ts              Exposes window.api (typed as PenApi) to the renderer through contextBridge
  project-store.ts        Reading and writing book folders: meta, chapters, entities, map image
  ai-cache.ts             ai-cache/<id>.txt: the chapter text the AI last read (for "how much changed")
  ai/reader.ts            The AI reader: builds the prompt, calls Claude/Ollama, validates the answer
  ai/context.ts           Pure helpers for the reader (what to send, merging partial answers)
  ai/schema.ts            zod schema: the only shape an AI answer may have
src/shared/               Pure code and types used by both processes. No Electron, DOM or Node imports.
  types.ts                Every persisted type, settings defaults, and the PenApi contract
  hash.ts                 FNV-1a hash of chapter text (change detection)
  diff.ts                 Bag-of-words "changed words" count
  mentions.ts             Whole-word name matching (AI context + chapter sidebar)
  pricing.ts              Claude prices and cost calculation
src/renderer/             The UI (runs in the sandboxed browser window)
  main.tsx, App.tsx       Bootstrapping, top-level effects (load sections, spellcheck, theme)
  api.ts                  `api()` accessor for window.api
  store.ts                useApp: settings, open project + meta, navigation, save state, flush registry
  entities.ts             useEntities: characters, plan, lore, places, ai-history; debounced per-file saves
  modules/registry.tsx    The sections shown in the left rail
  components/             React components (one module page per *Module.tsx)
  editor/                 ProseMirror plugins and the spellcheck worker
  ai/runner.ts            AI queue, end-of-session mode, cost estimate (useAi store)
  ai/apply.ts             Turns an AI answer into entity changes, records and undoes runs
  lib/text.ts             Pure document helpers: word count, doc -> text/markdown/html, book export
  styles.css              All styles, themes via [data-theme]
tests/                    *.test.ts (Vitest) and smoke.e2e.mjs (Playwright + Electron)
scripts/                  build-electron.mjs (esbuild), check-deps.mjs (pre-dev/build guard)
build/                    App icons for electron-builder
.github/workflows/        ci.yml (typecheck, unit, build, e2e on Linux), windows-installer.yml
```

## Processes and the security boundary

```
┌──────────────────────── Renderer (sandboxed, contextIsolation) ────────────────────────┐
│ React UI ── zustand stores ── api() ──► window.api (PenApi)                              │
└──────────────────────────────────────────────┬──────────────────────────────────────────┘
                                               │ ipcRenderer.invoke('<area>:<action>', ...)
┌──────────────────────────── Main process (Node) ────────────────▼──────────────────────┐
│ ipcMain.handle(...) ──► project-store.ts (fs) · ai/reader.ts (network) · dialogs · net  │
└─────────────────────────────────────────────────────────────────────────────────────────┘
```

- The renderer has **no Node access**: `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`.
  Everything it needs from the system goes through `window.api`.
- `PenApi` in `src/shared/types.ts` is the single contract. `preload.ts` implements it with
  `ipcRenderer.invoke`, `main.ts` registers a matching `ipcMain.handle` for every channel.
  Channel names are `area:action` (`chapter:write`, `ai:read-chapter`).
- The packaged app has a strict CSP (injected by `vite.config.mts`, not in dev): no remote scripts, no
  remote `connect-src`. That is why every network call (LanguageTool, Claude, Ollama) is made from the main
  process with `net.fetch` or the Anthropic SDK, never from the renderer.
- Navigation away from the app is blocked (`will-navigate`) and `window.open` links go to the system browser.
- The Claude API key is stored encrypted with `safeStorage` (DPAPI on Windows) in `userData/claude-key.bin`.
- Imported manuscript fonts live in `userData/fonts/` (`electron/fonts.ts`). The renderer gets their bytes
  over IPC (`fonts:read`, by a name from the folder listing only) and registers them with the `FontFace` API,
  so the CSP needs no new font source.
  The renderer can only ask *whether* a key exists and set or clear it; it never reads it back.
- File paths and ids from the renderer are validated in the main process: ids must match
  `/^[A-Za-z0-9_-]+$/`, entity kinds must be in the known list (`project-store.ts`).

## State in the renderer

There are three zustand stores. Components subscribe with selectors (`useApp((s) => s.x)`); code outside
React uses `useApp.getState()`.

| Store | File | Holds |
| --- | --- | --- |
| `useApp` | `store.ts` | Settings, the open project (`path` + `ProjectMeta`), active module and chapter, save state, focus mode, the flush registry |
| `useEntities` | `entities.ts` | Lists of each entity kind for the open book, with debounced saving |
| `useAi` | `ai/runner.ts` | AI status, read queue, cost spent this session |

Editor-local state (the TipTap document, find bar, context menu) lives in `ChapterEditor` and is not in a
store. The chapter document is only in memory while the chapter is open; it is read from disk on mount.

## Saving model

Everything autosaves. There is no "Save" step the user must remember (Ctrl+S just flushes early).

- **Chapter text**: `ChapterEditor` saves 800 ms after the last keystroke (`SAVE_DELAY`), writing
  `chapters/<id>.json`, then updates `wordCount` and `textHash` in the meta.
- **Project meta** (`pen-and-paper.json`): `useApp.updateMeta()` updates memory immediately and schedules a
  write 600 ms later.
- **Entities**: `useEntities.add/update/replace` mark the item pending and write each pending item to its own
  file 600 ms later. `remove` writes immediately (moves the file to `.trash`).
- **Flush registry**: anything with unsaved state registers a flush function with `useApp.registerFlush()`.
  `flushAll()` runs all of them and then saves the meta. It runs on chapter switch, chapter delete, closing the
  book, export, before an AI read, Ctrl+S, and when the window closes.
- **Window close**: main intercepts `close`, sends `app:before-close`, the renderer flushes and answers
  `app:close-ready`. Main closes anyway after 4 seconds.
- **Atomic writes**: every JSON write uses `writeFileAtomic` (write a temp file, then rename).
- **Nothing is hard-deleted**: chapters go to `chapters/.trash/`, entities to `<kind>/.trash/`, an old map
  image is renamed to `maps/previous-<time>.<ext>`.
- The save dot in the rail shows `saved / unsaved / saving / error` from `useApp.saveState`.

## Startup and lifecycle

1. `main.ts`: `app.whenReady()` → `registerIpc()` → `createWindow()`. Dev loads `VITE_DEV_SERVER_URL`,
   production loads `dist/index.html`.
2. `main.tsx` renders `<App>` inside an `ErrorBoundary`.
3. `App` calls `useApp.init()` (loads settings and fills missing fields from `DEFAULT_SETTINGS`).
   No project → `<Welcome>` (create, open, recent books). Project → `<Workspace>`.
4. When a project opens, `App` loads all entity lists (`useEntities.load`), then calls `endSession()` so the
   optional end-of-session AI mode can catch up on chapters changed last time.
5. `App` also keeps the spellchecker in sync: language, custom words, character names as known words.
6. `Workspace` renders the left rail from `MODULES` and the active module inside its own `ErrorBoundary`.
7. Closing the book: `closeProject()` flushes, cancels queued AI reads, clears the project.

## Error handling

- `ErrorBoundary` wraps the whole app, each module page and the settings dialog, so a crash shows a panel
  with a way back instead of a blank window. Text is always saved before, so the panel can say so.
- `backgroundOutdated()` detects a stale preload (missing `window.api.*` areas), which happens when running
  from source after pulling without `npm install` / restarting dev. A banner tells the user what to do.
- IPC errors arrive in the renderer as `Error invoking remote method '<channel>': Error: <message>`. Strip the
  prefix before showing it (see `cleanError` in `ai/runner.ts`).
- Main-process errors meant for the user are thrown as plain `Error` with a sentence the writer can act on
  ("Add your Claude API key in Settings first.").

## Build and release

- `npm run dev`: Vite dev server on port 5173 + esbuild watch for main/preload + Electron.
- `npm run build`: `tsc --noEmit`, `vite build` → `dist/`, esbuild → `dist-electron/`.
- `npm run dist`: build + `electron-builder --win` → `release/Pen-and-Paper-Setup-<version>.exe`.
- `predev` / `prebuild` run `scripts/check-deps.mjs`, which stops with a clear message if packages are missing.
- Dictionaries are copied into the installer's `resources/dictionaries/` (`extraResources`) and loaded from
  there when packaged, from `node_modules` in dev (`dictionaryDir` in `main.ts`).
- CI (`ci.yml`, Node 26, Ubuntu): `npm ci`, typecheck, unit tests, build, e2e under `xvfb-run`.
- Release (`windows-installer.yml`): run by hand or push a tag `v*`. It builds the installer on
  `windows-latest`, uploads it as an artifact, and on a tag creates a GitHub release with the `.exe`.
  Bump `version` in `package.json` before tagging.
