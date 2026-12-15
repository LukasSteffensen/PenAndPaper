# Pen and Paper

A desktop app for Windows for writing a book and keeping track of its characters, storyline, map and lore.
Everything is stored locally on your PC, as plain files in a folder you choose.

## Install

Download the latest `Pen-and-Paper-Setup-x.y.z.exe` from the repository's **Releases** page (or from the
**Windows installer** workflow run under **Actions**) and run it. Windows SmartScreen may warn that the app
is unrecognised because the installer isn't code-signed; choose **More info → Run anyway**.

## What it does today

- **Writing area:** chapter list to jump around the book (drag to reorder, double-click to rename),
  a page-style editor with headings, bold/italic/underline/strike, quotes, lists, scene breaks and alignment.
- **Book pages:** the writing page has the size, margins and text size of a printed page (6 × 9 in trade
  paperback by default; also digest, royal, A5, B-format, pocket and double-spaced A4/Letter manuscript, or
  your own size). A dashed cut shows where each new page starts, and the status bar shows "Page 3 of 12".
  Only the view changes, never the text.
- **Smart typography:** curly quotes (per language), em dashes and ellipses as you type.
- **Spelling:** red underlines from Hunspell dictionaries (English US/UK, German, Danish), offline.
  Right-click for suggestions, *Add to book dictionary* for names and invented words.
- **Grammar and style (optional):** blue underlines from [LanguageTool](https://languagetool.org),
  either a local server on your PC (private) or the public server. Off by default.
- **Find and replace** (Ctrl+F / Ctrl+H), **focus mode** (F11), word counts per chapter, book and session,
  a word goal, chapter status (idea/draft/revised/final), synopsis and notes per chapter.
- **Chapter overview** board with a card per chapter and its summary, search and filters, and cards that
  load as you scroll so hundreds of chapters stay fast.
- **Plan:** an outline in parts (acts) and beats, drag beats between parts, link beats to chapters.
- **Lore:** a wiki of entries by category (place, faction, history, magic, item, creature, culture) with tags.
- **Map:** load an image of your world, pin places on it (scroll to zoom, drag to pan, drag pins to move).
  Each place lists the characters whose location mentions it.
- **AI reader:** reads your chapters and fills in characters (info, equipment, location, goal), lore, places,
  plan beats and chapter summaries. Use Claude with your own API key (stored encrypted on your PC), or a
  local model through [Ollama](https://ollama.com) so nothing leaves your PC. For Ollama you set the largest
  context size your GPU handles (8k to 64k); each chapter uses the smallest size it fits in, so short ones stay fast.
  - **Manual by default:** press **Read with AI** in the editor toolbar, on a chapter in the list, or on its
    overview card. Each chapter shows whether its AI notes are up to date or the text changed since.
  - **Optional end-of-session mode** (Settings): after 10 minutes without writing, or the next time you open
    the book, it reads the chapters you changed by at least N words (default 200). Small edits add up.
  - **Whole book:** read only changed chapters, or re-read everything, with a request count and cost estimate first.
  - **Long books:** each read only sends the notes the chapter mentions in full (others by name), and
    condenses summaries older than 20 chapters, so the cost per read stays roughly flat.
  - Every AI-filled field is tagged "Filled by AI", and each read is listed on the AI reader page where it
    can be undone.
- **Characters:** a sheet per character with aliases, role, general information, what they are currently
  equipped with, location, current goal and notes. Character names are never flagged as misspelled.
- **Character roadmap:** each character's Roadmap tab shows one road per goal, read left to right: the
  big steps that already happened (progress, setback, turning point, each with its chapter), a **Now** marker
  with where they are from the sheet (location, current goal), the steps you plan next on a dashed road, and
  the goal itself as the destination (reached or given up when it's settled). Planned outline beats that name
  the character are listed as "Coming up in your outline". The AI reader can add steps from the chapters it
  reads; it never removes yours or changes a status you set.
- **Autosave** (and Ctrl+S), atomic file writes, deleted chapters go to `chapters/.trash`.
- **Export** to Markdown, HTML (opens in Word) or plain text.
- Light, sepia and dark themes; adjustable font, page size, margins, text size, line spacing and zoom.
- **Manuscript font:** Bookerly by default when it is on your PC, and **Import font…** in Settings for your own
  .ttf/.otf/.woff/.woff2 files (Bookerly is Amazon's font, so the app can't include it; import your copy).
- **Modern, calm interface:** one design system everywhere (bundled Inter and Newsreader fonts, warm paper
  palette, consistent controls and focus rings, gentle motion that respects "reduce motion"), a **Ctrl+K
  command palette** to jump to any chapter, character, lore entry, place or action, **Ctrl+1…7** for the
  sections, and empty states that explain what goes on each page. See [docs/design.md](docs/design.md).

## Roadmap

1. Writing area ✅
2. Private repo and Windows installer ✅
3. Characters: general info, currently equipped with, location, current goal ✅
4. Chapter summaries ✅
5. Planning: story outline ✅
6. Lore wiki ✅
7. World map with pinned places ✅
8. AI reader that keeps sections 3 to 7 up to date from the manuscript ✅
9. Visual goal progress: a roadmap per character, from what happened to what is planned ✅
10. Book page layout with page breaks ✅
11. Ollama context size that adapts to each chapter, for smaller GPUs ✅
12. Modern UI: design system, command palette, keyboard navigation, redesigned screens ✅
13. Bookerly as the default manuscript font, and importing your own fonts ✅

**AI rule:** the AI only *reads* the manuscript. It never writes, rewrites or suggests changes to the book text.
This is enforced in code:
- `electron/ai/` (which talks to the model) only imports read functions; a unit test fails if it ever writes files.
- The model must answer in a fixed schema (`electron/ai/schema.ts`) that only describes side-section updates.
- `src/renderer/ai/apply.ts` (which applies the answer) has no access to chapter text.
- The end-to-end test checks the chapter file is byte-for-byte unchanged after an AI read.
- The AI never overwrites a chapter summary you wrote yourself, and a read of an earlier chapter never
  overwrites a character's current location, equipment or goal set from a later chapter.
- Goal steps are merged, not replaced: the AI never removes your steps or changes a goal status you set.

## Book folder format

```
My Book/
  pen-and-paper.json     title, author, language, chapter order and metadata, book dictionary
  chapters/<id>.json     chapter text (TipTap/ProseMirror JSON)
  chapters/.trash/       deleted chapters
  characters/<id>.json   one file per character
  plan/<id>.json         one file per part of the outline, with its beats
  lore/<id>.json         one file per lore entry
  places/<id>.json       one file per map place (pin position as 0..1 fractions of the image)
  maps/world.<ext>       the world map image
  ai-history/<id>.json   one file per AI read, with every change it made (for undo)
  ai-cache/<id>.txt      the chapter text as the AI last read it (to measure how much changed)
Deleted items go to a .trash folder next to them.
```

You can put a book folder in git, OneDrive or Dropbox for backup and sync.

## Development

Requires Node.js 26 (the version CI uses; 22 or newer works).

```bash
npm install
npm run dev        # start the app with hot reload
npm test           # unit tests
npm run test:e2e   # build and run the end-to-end smoke test (Playwright + Electron)
npm run dist       # build the Windows installer into release/ (run on Windows)
```

Stack: Electron, React, TypeScript, Vite, TipTap (ProseMirror), nspell (Hunspell), zustand.

Developer documentation (architecture, how each feature works, data format, code rules and recipes) is in
[`docs/`](docs/README.md); [`CLAUDE.md`](CLAUDE.md) has the short version.

- `electron/` main process: windows, file storage, dialogs, LanguageTool requests
- `src/shared/` types shared by main and renderer
- `src/renderer/` the UI; `modules/registry.tsx` lists the sections in the left rail
- `src/renderer/editor/` spellcheck, grammar and search plugins for the editor
