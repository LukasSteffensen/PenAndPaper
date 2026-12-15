# Development workflows

Step-by-step recipes for the changes that come up most. Follow [guidelines.md](guidelines.md) throughout.

## Setup and commands

Node.js 26 (what CI uses; 22+ works). After every pull, run `npm install` (the `predev`/`prebuild` check stops
you with a message if you forgot).

```bash
npm install
npm run dev          # Vite on :5173 + esbuild watch + Electron, with hot reload for the renderer
npm run typecheck    # tsc --noEmit
npm test             # Vitest unit tests (tests/*.test.ts)
npm run test:e2e     # build, then drive the real app with Playwright (tests/smoke.e2e.mjs)
npm run dist         # Windows installer into release/ (run on Windows)
npm run dist:dir     # unpacked app, any OS (useful to smoke-test a packaged build)
```

Changes to `electron/` are rebuilt by the watcher but need an app restart; renderer changes hot-reload.

On Linux without a display (CI, cloud sessions) run the e2e test under xvfb:

```bash
npm run build && CI_HEADLESS=1 xvfb-run -a -s "-screen 0 1400x900x24" node tests/smoke.e2e.mjs
```

Set `SHOTS_DIR=/some/dir` to save screenshots of each step.

### Test hooks (environment variables)

| Variable | Effect |
| --- | --- |
| `PEN_USER_DATA` | Use this folder for settings and the key instead of the real userData |
| `PEN_TEST_CREATE_DIR` | "Create book" skips the folder dialog and creates the book here |
| `PEN_TEST_MAP_IMAGE` | "Choose map image" skips the dialog and uses this file |
| `PEN_TEST_FONT_FILES` | "Import font" skips the dialog and imports these files (separated by `path.delimiter`) |
| `PEN_TEST_CLAUDE_KEY` | Use this Claude key instead of the stored one |
| `APP_EXEC` | Run the e2e test against a packaged executable |
| `CI_HEADLESS` | Software GL flags for Electron in CI |

Any new native dialog needs a similar hook so the e2e test can get past it.

## Add an IPC call

1. Add the method to `PenApi` in `src/shared/types.ts`, in the right area, with a doc comment.
2. Implement it in `electron/preload.ts` with `ipcRenderer.invoke('<area>:<action>', ...)`.
3. Register `ipcMain.handle('<area>:<action>', ...)` in `registerIpc()` in `electron/main.ts`. Put real logic in
   a module (`project-store.ts` or a new file), keep the handler a one-liner where possible.
4. Validate every argument that becomes a path or selects behaviour.
5. If the renderer can't work without the new area, add it to the check in `backgroundOutdated()`
   (`ErrorBoundary.tsx`) so a stale dev build shows the "run npm install" banner instead of crashing.
6. Call it from the renderer through `api()`.

## Add a field to an existing entity (e.g. a character's "age")

1. Add it to the interface in `src/shared/types.ts`.
2. Give it a default in the factory in `src/renderer/entities.ts` (`newCharacter`). Old files get it through
   `normalize()` automatically.
3. Add the input to the sheet (e.g. `CharacterSheet`), using `update(kind, id, patch)` and a `SourceTag`.
4. If the AI should fill it, follow "Changing the AI reader safely" in [ai-reader.md](ai-reader.md).
5. Add an e2e step that edits it and checks the JSON file on disk.

## Add a new entity kind (a new kind of note, one file per item)

1. Define `interface Thing extends EntityBase` in `types.ts` and add `things: Thing` to `EntityKinds`.
2. Add `'things'` to `ENTITY_KINDS` (and `RESERVED_DIRS` if the folder should exist in new books) in
   `electron/project-store.ts`, and to `KINDS` in `src/renderer/entities.ts`.
3. Add `things: []` to the store's initial state and to `clear()`, a `newThing()` factory, and normalize and
   sort it in `load()`.
4. Build the page as a module (next recipe).
5. Document the folder in `docs/data-format.md`, the README and the `ProjectMeta` comment.

## Add a module (a page in the left rail)

1. Create `src/renderer/components/ThingsModule.tsx` exporting `ThingsModule`.
2. Add an icon to `Icons.tsx` if needed.
3. Add the id to `ModuleId` and an entry to `MODULES` in `modules/registry.tsx` (order = rail order).
   `comingSoon: true` with `ComingSoon` shows a placeholder.
4. Styles go in `styles.css` under a `/* ---------- Things ---------- */` heading, using the tokens from
   [design.md](design.md). Reuse the building blocks (`overview-head` page header, `sidebar`, `sheet`,
   `empty-editor` with an `empty-icon`) before adding new ones.
5. Add it to the command palette if it has items worth jumping to (`CommandPalette.tsx`).
6. Add an e2e step that opens it (`rail('<label>')`) and does the main action.

## Add a book-level setting (travels with the book)

1. Add it to `ProjectMeta` and give a default in both `newProjectMeta()` and `normalizeMeta()`.
2. Edit it in the "This book" section of `SettingsDialog.tsx` via `updateMeta`.

## Add an app-level setting (this PC only)

1. Add it to `AppSettings` and `DEFAULT_SETTINGS`. If it's inside a new nested object, merge that object in
   both `readSettings()` (`main.ts`) and `useApp.init()` (`store.ts`).
2. Edit it in `SettingsDialog.tsx` via `updateSettings`.

## Add an editor feature

- Formatting that TipTap ships: add the extension in `ChapterEditor`'s `extensions`, a button in `Toolbar.tsx`,
  and teach `lib/text.ts` (`docToText`, `docToMarkdown`, `docToHtml`) the new node or mark so word counts,
  the AI reader and export see it. Add an export test in `tests/text.test.ts`.
- A checker or highlighter: write a ProseMirror plugin like `editor/spellcheck.ts` with a `PluginKey`, state
  holding a `DecorationSet`, mapping decorations through `tr.mapping` on doc changes, and debounced async work
  in the plugin `view()`. Set `addToHistory: false` on decoration-only transactions so they don't pollute undo.
- Never change the book text from code: not from a plugin, a background process, a checker or the AI. Plugins
  may only add decorations (underlines, highlights) on top of the text.

## Add a spelling language

1. `npm install -D dictionary-xx` (from the `wooorm/dictionaries` family).
2. Add it to `SpellLanguage` in `types.ts`, `DICTIONARY_PACKAGES` in `main.ts`, `LANGUAGES` in
   `SettingsDialog.tsx`, `QUOTES` in `ChapterEditor.tsx`, and `build.extraResources` in `package.json`.

## Change the Claude models or prices

Look up the current model ids and prices on the web first. Update `CLAUDE_PRICES` in `src/shared/pricing.ts`
and `DEFAULT_SETTINGS.ai.claudeModel` if the default changes. (The model is a free-text field in Settings, so
users can type any id; unknown ids are priced as Opus.) Update the pricing test in `tests/ai.test.ts`.

## Release a new version

1. Make sure `main` is green in CI.
2. Bump `version` in `package.json` (semver: patch for fixes, minor for features) and merge.
3. Tag and push: `git tag v0.2.0 && git push origin v0.2.0`. The **Windows installer** workflow builds
   `Pen-and-Paper-Setup-0.2.0.exe` and publishes a GitHub release with generated notes.
   To get an installer without a release, run that workflow by hand from the Actions tab.

## Before opening a PR (checklist)

- [ ] `npm run typecheck` and `npm test` pass; e2e passes (or CI runs it).
- [ ] New behaviour has a unit test and/or an e2e step that checks the files on disk.
- [ ] No path from renderer input reaches the disk unvalidated; no network call from the renderer.
- [ ] Old books still open (new fields have defaults).
- [ ] The AI still cannot touch the manuscript (the `ai.test.ts` guards pass unchanged).
- [ ] New UI works in light, sepia and dark, and icon buttons have titles.
- [ ] README feature list / roadmap and the relevant `docs/` file are updated.
