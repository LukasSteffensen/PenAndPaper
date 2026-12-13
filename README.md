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
- **Smart typography:** curly quotes (per language), em dashes and ellipses as you type.
- **Spelling:** red underlines from Hunspell dictionaries (English US/UK, German, Danish), offline.
  Right-click for suggestions, *Add to book dictionary* for names and invented words.
- **Grammar and style (optional):** blue underlines from [LanguageTool](https://languagetool.org),
  either a local server on your PC (private) or the public server. Off by default.
- **Find and replace** (Ctrl+F / Ctrl+H), **focus mode** (F11), word counts per chapter, book and session,
  a word goal, chapter status (idea/draft/revised/final), synopsis and notes per chapter.
- **Chapter overview** board with a card per chapter and its summary.
- **Plan:** an outline in parts (acts) and beats, drag beats between parts, link beats to chapters.
- **Lore:** a wiki of entries by category (place, faction, history, magic, item, creature, culture) with tags.
- **Map:** load an image of your world, pin places on it (scroll to zoom, drag to pan, drag pins to move).
  Each place lists the characters whose location mentions it.
- **Characters:** a sheet per character with aliases, role, general information, what they are currently
  equipped with, location, current goal and notes. Character names are never flagged as misspelled.
- **Autosave** (and Ctrl+S), atomic file writes, deleted chapters go to `chapters/.trash`.
- **Export** to Markdown, HTML (opens in Word) or plain text.
- Light, sepia and dark themes; adjustable font, size and page width.

## Roadmap

1. Writing area ✅
2. Private repo and Windows installer ✅
3. Characters: general info, currently equipped with, location, current goal ✅
4. Chapter summaries ✅
5. Planning: story outline ✅
6. Lore wiki ✅
7. World map with pinned places ✅
8. AI reader that keeps sections 3 to 7 up to date from the manuscript

**AI rule:** the AI only *reads* the manuscript. It never writes, rewrites or suggests changes to the book text.
This is enforced in code: the AI module has read-only access to chapters and can only write to the side sections.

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
Deleted items go to a .trash folder next to them.
```

You can put a book folder in git, OneDrive or Dropbox for backup and sync.

## Development

Requires Node.js 22.

```bash
npm install
npm run dev        # start the app with hot reload
npm test           # unit tests
npm run test:e2e   # build and run the end-to-end smoke test (Playwright + Electron)
npm run dist       # build the Windows installer into release/ (run on Windows)
```

Stack: Electron, React, TypeScript, Vite, TipTap (ProseMirror), nspell (Hunspell), zustand.

- `electron/` main process: windows, file storage, dialogs, LanguageTool requests
- `src/shared/` types shared by main and renderer
- `src/renderer/` the UI; `modules/registry.tsx` lists the sections in the left rail
- `src/renderer/editor/` spellcheck, grammar and search plugins for the editor
