# How the features work

One section per feature: what it does for the writer, where the code is, and the details that matter when
changing it. The AI reader is big enough to have its own file: [ai-reader.md](ai-reader.md).

## Welcome screen and books

`components/Welcome.tsx`, `electron/project-store.ts`

- **Create**: `project.create(title, author)` asks for a parent folder, then `createProject()` makes
  `<parent>/<sanitized title>/` (adds ` (2)`, ` (3)` if taken), the section folders, `pen-and-paper.json`
  and one empty first chapter.
- **Open**: pick the `pen-and-paper.json` file (anything else is rejected) or click a recent book.
  `openProject()` accepts either the folder or the file, and runs `normalizeMeta()` so older or hand-edited
  files load.
- **Recent books** ("Your books"): `settings.recentProjects` (last 10), shown with a small cover. A recent
  entry that fails to open is removed.
- Layout: the brand and what the app does on the left, the create form and your books in a card on the right
  (stacked on narrow windows).
- **Close book**: rail button → `useApp.closeProject()` (flush, cancel AI reads, back to Welcome).

## Workspace and modules

`components/Workspace.tsx`, `modules/registry.tsx`

- The left rail lists `MODULES`: Manuscript, Chapter overview, Characters, Plan, Map, Lore, AI reader,
  then Search (command palette), Export, Settings, Close book and the save dot. Rail buttons are found by
  `aria-label`; their tooltip (label and shortcut) is drawn by CSS from `data-tip`, so there is no `title`.
- `useApp.module` is the active page. Each page renders inside its own `ErrorBoundary` keyed by module.
- Global shortcuts (in `Workspace`): F11 or Ctrl+Shift+F focus mode, Esc leaves it, Ctrl+S flushes all,
  Ctrl+1…7 open the sections in rail order, Ctrl+K opens the command palette, Ctrl+, opens Settings.
- **Command palette** (`components/CommandPalette.tsx`, `useApp.paletteOpen`): one search over sections,
  chapters, characters, lore entries, places and actions (new chapter, new character, new lore entry, switch
  theme, focus mode, export, settings, close book). Every word typed must match (`lib/search.ts`); titles that
  start with the query come first, at most 6 per group. Arrow keys move, Enter opens, Esc closes. Lore entries
  and places open through `openLore(id)` / `openPlace(id)` (`focusLoreId` / `focusPlaceId`), like
  `openCharacter`.
- Other pages can navigate with `setModule(id)`, `selectChapter(id)` (opens the Manuscript) or
  `openCharacter(id)` (opens Characters with that character selected via `focusCharacterId`).

## Manuscript: chapter list

`components/ChapterList.tsx`, `ManuscriptModule.tsx`

- Click to open, double-click to rename, drag the grip to reorder (`@dnd-kit/sortable` → `moveChapter`).
- Each row shows number, title (summary as tooltip), the AI state button, status dot and word count.
- Delete asks for confirmation, flushes, removes the chapter from the meta and moves its file to
  `chapters/.trash/<id>.<time>.json`.
- `ManuscriptModule` mounts `ChapterEditor` keyed by `chapterId:language`, so switching chapter or book
  language gives a fresh editor (and a fresh undo history).

## Manuscript: the editor

`components/ChapterEditor.tsx`, `Toolbar.tsx`, `StatusBar.tsx`, `NotesPanel.tsx`, `ContextMenu.tsx`

- `ChapterEditor` reads `chapters/<id>.json` from disk, then mounts `LoadedEditor` with TipTap.
- Extensions: StarterKit (headings 1–3, no links), TextAlign, Typography (smart quotes per language from
  `QUOTES`, em dashes, ellipses), Placeholder, and our `Spellcheck`, `Grammar` and `Search` plugins.
- **Saving**: `onUpdate` marks dirty and debounces `save()` by 800 ms. `save()` writes the doc, recomputes
  plain text, `wordCount` and `textHash`, updates the meta only if they changed, then calls
  `noteChapterSaved()` for the AI pending list. `save` is registered as a flusher and runs on unmount.
- **Word counts**: `countWords` in `lib/text.ts` (letters/digits with inner apostrophes and hyphens count as
  one word). Status bar: chapter (live), selection, book (live for the open chapter, saved for the rest),
  "this session" (book total minus the total when the book was opened).
- **Chapter details panel** (toolbar button): status, the characters mentioned in this chapter (counted with
  `countMentions`, click to open their sheet), summary (with "Filled by AI" tag), notes. Editing the summary
  by hand clears `summarySource`, which protects it from the AI from then on.
- **Context menu**: right-click on a red underline → suggestions, *Add to book dictionary*, *Ignore for now*;
  on a blue underline → LanguageTool replacements, *Ignore this rule*; always cut/copy/paste.
- **Focus mode** (`useApp.focusMode`): hides the rail and chapter list, fades toolbar and status bar until
  hovered, removes the page frame, and toggles OS fullscreen through IPC.
- The chapter title above the page is editable; Enter or Arrow Down moves into the text.

## Manuscript: book pages and page breaks

`components/PageBreaks.tsx`, `lib/pages.ts`, `settings.page` (`PageLayout` in `shared/types.ts`)

- **Book layout** (default): the page is drawn at its printed size. Millimetres and points become CSS pixels
  (96 px per inch) times the zoom, and everything scales together, so a page holds the same text at any
  zoom. `pageMetrics()` turns the settings into sizes and keeps hand-edited values in range.
- **Presets** (`PAGE_PRESETS`): trade paperback 6 × 9 in (default), digest, royal, A5, B-format, pocket, and
  double-spaced A4/Letter manuscript. Choosing one sets size, margins, text size, line spacing, paragraph style
  and justification; the writer can change each afterwards. Editing the size switches the preset to *Custom*.
- **Page breaks**: `usePagination` measures the line boxes of the chapter heading and every text block
  (`Range.getClientRects`, grouped into lines by `mergeLines`) and `paginate()` moves each line that doesn't
  fit completely to the next page, as print would. Each break draws a dashed cut with notches and "Page N" in
  the margin. It re-measures 150 ms after an edit, on resize (`ResizeObserver`) and when fonts load. The text
  area gets a `min-height` so the last page shows as a full page.
- Status bar: "Page X of Y" for the cursor; its tooltip shows the measured characters per full page, and a
  click opens Settings. Each chapter starts on page 1 (chapters start on a new page in print).
- Paragraph style (indented first line with no gap and no indent after a heading or scene break, or a blank
  line between paragraphs) and justification are CSS on `.book-page` only. **Display only**: nothing here
  changes the document, and the e2e test checks the chapter file is unchanged after switching layouts.
- **Free layout** (`mode: 'screen'`) is the older look, sized by `editorFontSize` and `editorWidth`.

## Spelling

`editor/spellcheck.ts`, `editor/spell-client.ts`, `editor/spell.worker.ts`, `editor/rank.ts`, `editor/textblocks.ts`

- Hunspell dictionaries (en-US, en-GB, de-DE, da-DK) are loaded by the main process (`dictionary:load`) and
  handed to a Web Worker running nspell, so checking never blocks typing.
- `spellClient` (singleton) caches a verdict per word, batches unknown words to the worker, and emits a
  change event when the dictionary loads or words are added.
- The `Spellcheck` ProseMirror plugin collects words (`collectWords`: letters with inner apostrophes, skips
  tokens next to digits, `@`, `_`, slashes, and single letters), checks them, and sets inline decorations
  with class `spell-error`. It re-runs 350 ms after a doc change, 600 ms after a selection change, and never
  flags the word the cursor is still at the end of.
- Correct without being in the dictionary: the book's `customWords` (*Add to book dictionary*, saved in the
  meta), words ignored this session, and every word of every character name and alias (`setKnownNames`,
  including the `'s` possessive).
- nspell returns suggestions roughly alphabetically; `rank.ts` re-orders them by edit distance (counting a
  transposition as one edit), with bonuses for same letters, same first letter, same length and a single
  dropped letter, and a penalty for adding capitals. The top 7 are shown.
- Electron's own spellchecker is off (`spellcheck: false`) so behaviour is the same on every machine.

## Grammar and style (optional)

`editor/grammar.ts`, `grammar:check` in `electron/main.ts`

- Off by default. Settings → Proofing: enable and choose a LanguageTool server (local `localhost:8081`
  for privacy, or the public API).
- `grammarClient` caches results **per paragraph text**, so only changed paragraphs are sent. Unchecked
  paragraphs are joined in batches of at most 15,000 characters with at least 3.5 s between requests
  (public server rate limit), and the matches are split back onto their paragraphs.
- LanguageTool's spelling matches are dropped; Hunspell owns spelling (it knows custom words and names).
- The request goes through the main process (CSP blocks it from the renderer). Errors become a status in
  the status bar, never a crash.

## Find and replace

`editor/search.ts`, `components/FindBar.tsx`

- Ctrl+F find, Ctrl+H replace, inside the open chapter only. Optional case sensitivity.
- The `Search` plugin keeps `{term, matches, current}` in plugin state and decorates matches
  (`search-match`, `search-current`). *Replace all* is one transaction (replacing from the end backwards so
  positions stay valid), so one Ctrl+Z undoes it.

## Chapter overview

`components/OverviewModule.tsx`

- A board of chapter cards: number, title, status, words, summary (editable), AI state.
- Header: chapter count, total words, progress toward `wordTarget`, counts per status. The status counts
  are buttons: click one to show only that status, click it again to show all.
- Each card has a coloured strip in its status colour and the word count next to the title.
- Search (title and summary) and filters (status, or "AI notes out of date").
- Cards render 60 at a time and load more when a sentinel scrolls into view (`IntersectionObserver`), so
  hundreds of chapters stay fast. Cards can be dragged to reorder.

## Characters

`components/CharactersModule.tsx`, `Character` in `shared/types.ts`

- List and a sheet per character: name, aliases (chips), role, general information, equipment (chips),
  location (suggests place names), current goal, goal progress, notes.
- Every edit goes through `useEntities.update`, which stamps `fieldSources[field] = { by: 'user', at }`.
  `SourceTag` shows "Filled by AI · from <chapter>" only when the last change came from the AI.
- Names and aliases are fed to the spellchecker as known words.
- Saved as `characters/<id>.json`; delete moves the file to `characters/.trash/`.
- The sheet has two tabs, **Profile** and **Roadmap**. The Roadmap tab widens the sheet to use the space.

### Character roadmap (goals)

`components/CharacterRoadmap.tsx`, `shared/goals.ts`

- `Character.goals` is a list of `CharacterGoal { title, status, statusBy, notes, steps }`. Each `GoalStep`
  has a kind (`progress`, `setback`, `turn`), a chapter (or none), `by` (`user` or `ai`) and `planned`
  (true for a step that hasn't been written yet; missing in older books, meaning false).
- **Now** panel at the top: location, current goal and goal progress text from the sheet, labelled with the
  chapter the story has reached (`nowChapter()`: the last chapter with words in it).
- One road per goal (`goalRoadmap()`): Start, the steps that happened in book order (solid road), a Now
  marker, the planned steps (dashed road), then the goal as the destination. A goal that is reached or given
  up ends at its destination with a tick or cross, and its planned steps are hidden. The road wraps onto new
  rows instead of scrolling sideways.
- Clicking a step opens it for editing in place (kind, text, chapter, "planned"); "Add what happened" and
  "Plan a step" add new ones (at the current chapter, or the next one for a plan).
- "Coming up in your outline" (`upcomingBeats()`): planned beats from the Plan whose title or description
  names the character, by name, alias or first name. Read-only.
- With no goals, a character with a current goal gets a "Start a roadmap" button that copies that text into a
  new goal (the text fields themselves are left as they are).
- Editing a step the AI added marks it as yours, so a re-read of that chapter leaves it alone. Changing the
  status sets `statusBy: 'user'`. The AI never adds planned steps.

## Plan (story outline)

`components/PlanningModule.tsx`, `PlanSection` / `PlanBeat`

- Columns are parts (acts), ordered by `order`. "Three acts" creates a starter outline.
- Each part holds an ordered list of beats with title, description, status (`planned / written / cut`)
  and linked chapters (click a linked chapter to open it).
- Beats can be dragged within and between parts. Beats are stored inside their part's file
  (`plan/<id>.json`), so moving a beat writes both parts.
- The AI reader marks planned beats as written and links the chapter when it sees them happen.

## Lore

`components/LoreModule.tsx`, `LoreEntry`

- A wiki of entries grouped by `LORE_CATEGORIES` (Place, Faction, History, Magic, Item, Creature, Culture,
  Other) with tags, a text body, search (title, content, tags) and a category filter.
- Saved as `lore/<id>.json`.

## Map

`components/MapModule.tsx`, `Place`, `map:*` IPC

- Choose an image: main copies it to `maps/world.<ext>` (renaming any old one to `previous-<time>`) and
  returns it as a data URL (CSP allows `img-src data:`). PNG, JPG, WebP, GIF.
- Pins store `x` and `y` as 0..1 fractions of the image, so they survive a resized or replaced image.
  `null` means "not on the map yet" (e.g. places the AI created); those are listed for placing.
- Scroll zooms around the cursor (0.2×–8×), drag pans, drag a pin to move it, "Add place" then click.
- Each place lists characters whose `location` contains the place name (case-insensitive substring).

## Export

`components/ExportDialog.tsx`, `lib/text.ts`

- Choose chapters and a format: Markdown, HTML (opens in Word) or plain text.
- Flushes first, reads each chapter file, renders with `bookToMarkdown / bookToHtml / bookToText`, and
  main writes the file chosen in a save dialog. Text is escaped for the target format.

## Settings

`components/SettingsDialog.tsx`, `AppSettings` in `shared/types.ts`

- **This book** (stored in the meta): title, author, language, word target, custom dictionary words.
- The dialog has a section index on the left (scroll-spy: the section you are reading is highlighted) and a
  footer with Done. `setSettingsOpen(true, 'page')` opens it at a section (the status bar's page count does).
- **Appearance** (app settings): theme (light, sepia, dark via `data-theme`), picked from small previews
  that use each theme's own tokens, and the manuscript font (below).
- **Manuscript font** (`settings.editorFont`, `settings.importedFont`): "Bookerly (book serif)" is the default
  (`serif`); its stack starts with `Bookerly`, then Iowan Old Style, Palatino and Georgia. Bookerly is Amazon's
  proprietary font, so it is not bundled: it is used when installed on the PC or imported. **Import font…**
  (`useFonts` in `renderer/fonts.ts`, `electron/fonts.ts`) copies .ttf/.otf/.woff/.woff2 files into
  `userData/fonts/` after checking the file header and size (20 MB max). Family, weight and style come from the
  file name (`parseFontFileName` in `shared/fonts.ts`: "Bookerly-BoldItalic.ttf" is Bookerly 700 italic), so a
  family's files can be imported together. A newly imported family (other than Bookerly, which the serif
  setting already uses) becomes the manuscript font, set as `editorFont: 'imported'`. Removing a font moves it
  to `fonts/.trash`. The font only changes how the page looks; page breaks re-measure on their own.
- **Writing page** (app settings, `settings.page`): book page or free layout; page size preset, width and
  height, margins (top, bottom, inside, outside, in mm), text size (pt), line spacing, paragraph style,
  justification, page breaks on/off and zoom. In free layout: font size and page width in pixels.
- **Proofing**: spelling on/off, grammar on/off and server URL.
- **AI reader**: provider (off, Claude, Ollama), mode (manual or end of session), minimum changed words,
  Claude model and key, Ollama URL, model and largest context size (8k to 64k, default 32k; each chapter uses the smallest size it fits in).
- App settings live in `<userData>/settings.json` and are merged over `DEFAULT_SETTINGS` on load (both in
  main and in `useApp.init`), so new settings need only a default. Nested objects (`ai`, `grammar`, `page`)
  are merged one level deeper.
