# Guidelines: principles and code rules

These are the rules for every change to Pen and Paper. "Must" rules are not negotiable without the owner
agreeing first. "Should" rules can be broken with a reason written in a comment or the PR.

## 1. Product principles

These come first because every code rule below serves them.

1. **Never change the book text. No exceptions.** The AI must never change the book text under any
   circumstances. No feature may modify chapter text on its own either: not a migration, not a cleanup, not
   a "fix". The book text is only ever what the writer wrote.
2. **The AI only reads.** It fills in the side sections and summaries; it never writes, rewrites, continues,
   critiques or suggests changes to the book. See [ai-reader.md](ai-reader.md) for the four code layers that
   enforce this. Never weaken one of them.
3. **Never lose work.** Autosave everything, flush before anything that reads files or closes, write
   atomically, never hard-delete (move to `.trash`), and never overwrite what the user wrote with something
   generated (summaries, undo, "later chapter wins").
4. **Local-first and private by default.** The book is a plain folder the user owns. The app works fully
   offline. Every network feature (grammar, Claude) is opt-in, off by default, and says where the text goes.
   A local option (LanguageTool server, Ollama) should exist where possible.
5. **Open every old book.** Any book created by an earlier version must open and keep all its data. See
   [data-format.md](data-format.md#compatibility-rules).
6. **Stay fast with big books.** Assume 300 chapters and 300,000 words. Heavy work goes off the main
   thread or is cached, lists are paged, AI context is trimmed to what the chapter mentions.
7. **Speak the writer's language.** UI text is plain, friendly and specific: "Add your Claude API key in
   Settings first.", not "Error: missing credential". No developer terms in the UI.
8. **Be honest about cost.** Before anything that costs money (Claude reads), show an estimate and ask; after,
   show what it actually cost.

## 2. Architecture rules

- **Must**: the renderer has no Node or Electron access. Anything touching the disk, OS, network or secrets
  is an IPC call implemented in `electron/`. Keep `sandbox`, `contextIsolation` and the CSP as they are.
- **Must**: `PenApi` in `src/shared/types.ts` is the single contract between processes. Every new channel is
  added there, in `preload.ts` and in `main.ts` together, named `area:action`.
- **Must**: the main process validates anything that becomes a path (ids against `ID_PATTERN`, kinds against
  the known list). Never build a path from renderer input without that check.
- **Must**: secrets (the Claude key) never cross into the renderer. The renderer may only ask whether one
  exists and set or clear it.
- **Must**: network requests happen in the main process with `net.fetch` or an SDK, never in the renderer.
- **Must**: `src/shared/` stays pure: no imports from `electron`, `node:*`, React or the DOM. Code needed by
  both processes goes here. (Known exception to clean up: `electron/ai-cache.ts` and `electron/ai/reader.ts`
  import `docToText` from `src/renderer/lib/text.ts`. It is pure, but should move to `src/shared/` the next
  time that file is touched.)
- **Should**: keep main-process modules thin and I/O-focused, and put decisions in pure functions that can
  be unit tested without Electron (as `electron/ai/context.ts` does for the reader).
- **Must**: everything the user creates autosaves. New editable state either goes through `useApp.updateMeta`,
  `useEntities.add/update`, or registers a flush with `useApp.registerFlush()` and unregisters on unmount.
- **Must**: write files only with `writeFileAtomic`; delete only by moving to a `.trash` folder.
- **Must**: changes to an entity's fields go through `useEntities.update` so `fieldSources` stays correct.
- **Should**: new top-level sections are modules in `modules/registry.tsx`, each a `*Module.tsx` page. A crash
  in a module must not take down the app (`Workspace` already wraps each in an `ErrorBoundary`).

## 3. TypeScript and code style

- TypeScript `strict`, with `noUnusedLocals` and `noUnusedParameters`. `npm run typecheck` must pass.
- No `any`. When a cast is unavoidable (generic store updates, IPC), narrow it as far as possible and keep it
  in one place; `as never` / `as unknown as X` only where the type system can't express a correct pattern.
- Types for anything persisted or sent over IPC live in `src/shared/types.ts`, with a doc comment for any
  field whose meaning isn't obvious (units, ranges, `null` meaning).
- Formatting (Prettier-like, no config file yet): 2 spaces, single quotes, no semicolons, no trailing
  commas, lines up to about 120 characters (long prompt strings excepted).
- Named exports. The only default export is `App`.
- File names: React components in `PascalCase.tsx`, everything else `kebab-case.ts` or a short lower-case
  noun (`store.ts`, `entities.ts`).
- Functions and variables `camelCase`, types and components `PascalCase`, true constants
  `UPPER_SNAKE_CASE` (`SAVE_DELAY`, `RECENT_SUMMARIES`). Name timing constants with their unit
  (`SESSION_IDLE_MS`) or document it.
- Prefer small pure functions and plain data over classes. Classes are used only for long-lived singletons
  with internal caches (`SpellClient`, `GrammarClient`) and React error boundaries.
- Dates are ISO strings (`new Date().toISOString()`), ids are UUIDs.

## 4. Comments and naming in code

- Every new file starts with a one- or two-line comment (add one to older files when you change them) saying what it is responsible for, and any rule it
  must keep (see `electron/ai/reader.ts`, `src/renderer/ai/apply.ts`).
- Exported functions get a short `/** ... */` comment when the name doesn't say everything: what it
  returns, side effects, and what it deliberately does not do.
- Comments explain *why* (a limit, a rule, a trap), not *what* the next line does.
- Write comments and UI text in plain English sentences.

## 5. React and state

- State that outlives a component or is shared goes in a zustand store; editor and dialog state stays local.
- Subscribe with narrow selectors (`useApp((s) => s.settings.theme)`), not the whole store, in components
  that render often. Outside React, use `useStore.getState()`.
- Store actions update memory synchronously and save in the background (debounced). Never make the UI wait
  for a disk write to show a change.
- Components key by identity when they hold per-item state (e.g. `ChapterEditor` keyed by chapter and
  language), rather than resetting state by hand.
- Long lists render in pages (see `OverviewModule`); expensive checks run in a worker or are cached.
- Icon-only buttons have a `title` (shown as tooltip and used by tests). Use real `<button>`, `<label>` and
  `<input>` elements so keyboard and screen readers work.
- Use the CSS variables from `styles.css` (`--text`, `--accent`, …) for every colour, and the spacing, radius,
  shadow and type tokens for every size (see [design.md](design.md)). Check new UI in all three themes
  (light, sepia, dark).
- Destructive actions ask first (`confirm(...)`) and say where the item goes ("moved to chapters/.trash").

## 6. Errors

- Main process: throw `Error` with a sentence the writer can act on. Translate library errors (see
  `readWithClaude`). Optional services (grammar) return a result with `ok: false` instead of throwing.
- Renderer: strip the IPC prefix (`Error invoking remote method ...`) before showing a message.
- Never swallow an error silently unless failure is expected and harmless; then say so in a comment
  (`// never read by the AI`). Log unexpected ones with `console.error` and context.
- A failure to save must be visible (save dot turns red with the message) and retried on the next save.

## 7. Dependencies

- Add a dependency only when it saves real work and is maintained. Prefer the platform or a small helper.
- All packages go in `devDependencies` (everything is bundled). If a package ships data files that are read
  at runtime, add them to `build.extraResources` and load them from `process.resourcesPath` when packaged.
- No dependency may load remote code or fonts at runtime (the CSP forbids it anyway).
- Check the licence allows bundling in a closed-source app.

## 8. Tests

- `npm run typecheck`, `npm test` and the e2e smoke test must pass before merging (CI runs all three).
- Pure logic (text, diff, mentions, pricing, AI context and merging) gets unit tests in `tests/*.test.ts`.
- Renderer stores can be tested in Vitest with a fake `window.api` (see the top of `tests/ai.test.ts`).
  Make the fake throw for calls the code under test must never make.
- Each user-facing feature gets at least one step in `tests/smoke.e2e.mjs` that checks the result **on disk**,
  not just on screen. External services are faked with a local HTTP server (see the Ollama fake).
- Bugs get a test that fails before the fix.
- Never delete, skip or loosen a test to make CI green, above all the "AI never touches the manuscript" tests.

## 9. Changes, docs and releases

- Work on a branch and open a PR to `main`; keep each PR to one feature or fix.
- In the same PR, update: the feature list and roadmap in `README.md`, the relevant file in `docs/`, and the
  folder listing if the book format changed.
- Commit messages: a short imperative summary of what the user gets ("Add chapter summaries, Plan, Lore and
  Map sections"), details in the body.
- Release: bump `version` in `package.json`, merge, tag `vX.Y.Z`; the Windows installer workflow publishes it.
