# Pen and Paper: guide for working on this repo

A local-first Electron + React + TypeScript desktop app (Windows) for writing a book and keeping track of its
characters, plot outline, lore and map, with an optional AI reader that fills those notes in from the text.

Read before changing code:

- [docs/architecture.md](docs/architecture.md): processes, IPC, stores, saving, build and release
- [docs/features.md](docs/features.md): how each feature works and where its code is
- [docs/ai-reader.md](docs/ai-reader.md): the AI reader in detail, and how its read-only rule is enforced
- [docs/data-format.md](docs/data-format.md): the book folder format and compatibility rules
- [docs/guidelines.md](docs/guidelines.md): principles and code rules (the full list)
- [docs/design.md](docs/design.md): the design system (what "modern" means here, tokens, building blocks)
- [docs/workflows.md](docs/workflows.md): commands, test hooks, recipes for common changes, PR checklist

## The rules that matter most

1. **Never change the book text. No exceptions.** The AI must never change the book text under any
   circumstances, and no code may change it on its own (no migration, cleanup or "fix").
2. **The AI only reads the manuscript.** It never writes, rewrites or suggests changes to it. Keep all four
   guards: no write imports in `electron/ai/`, the schema with no text field, `src/renderer/ai/apply.ts` with
   no chapter access, and the tests in `tests/ai.test.ts` and `tests/smoke.e2e.mjs`. Never loosen those tests.
3. **Never lose data**: autosave, `flushAll()` before anything that reads files, `writeFileAtomic` for every
   write, move to `.trash` instead of deleting, never overwrite what the user wrote with generated text.
4. **Every old book must still open**: new fields get defaults (`normalizeMeta`, entity factories,
   `DEFAULT_SETTINGS`); never rename or repurpose a stored field without a fallback.
5. **Renderer is sandboxed**: disk, OS, network and secrets only through `PenApi` (`src/shared/types.ts` →
   `electron/preload.ts` → `electron/main.ts`). Validate ids/paths in main. The Claude key never reaches the
   renderer.
6. **`src/shared/` is pure**: no Electron, Node or DOM imports.
7. **Private and offline by default**: network features are opt-in, off by default, and done in main.
8. Plain, friendly UI text; actionable error messages; confirm destructive actions; show cost before
   paid AI reads.

## Commands

```bash
npm install            # after every pull
npm run dev            # run the app with hot reload
npm run typecheck      # must pass
npm test               # unit tests, must pass
npm run test:e2e       # build + Playwright/Electron smoke test (use xvfb-run on headless Linux)
```

## Code style

TypeScript strict, no `any`, 2 spaces, single quotes, no semicolons, no trailing commas, ~120 columns,
named exports, new files start with a comment saying what they are for. zustand for shared state.

## When you finish a change

Update the README feature list and roadmap, the matching `docs/` file, and add tests (unit for logic, an e2e
step that checks the files on disk for user-facing features). Use web search to check facts that change over
time (model ids, prices, library APIs) instead of relying on memory.
