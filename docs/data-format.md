# Data format

A book is a folder the user owns. It must stay readable by a human, safe to sync (git, OneDrive, Dropbox)
and loadable by every later version of the app. Treat the format as a public API.

## Book folder

```
My Book/
  pen-and-paper.json        ProjectMeta: title, author, language, word target, chapter order + metadata,
                            custom dictionary words, aiPending
  chapters/<id>.json        ChapterFile: { id, doc } where doc is TipTap/ProseMirror JSON
  chapters/.trash/          <id>.<timestamp>.json for deleted chapters
  characters/<id>.json      Character (with its goals and their steps inside)
  plan/<id>.json            PlanSection (an act), with its beats inside
  lore/<id>.json            LoreEntry
  places/<id>.json          Place (x, y are 0..1 fractions of the map image, or null)
  maps/world.<ext>          The world map image (png, jpg, jpeg, webp, gif)
  maps/previous-<ts>.<ext>  Earlier map images
  ai-history/<id>.json      AiRun: one per AI read, with every change (for review and undo)
  ai-cache/<chapterId>.txt  Plain text of the chapter as the AI last read it
  <kind>/.trash/            Deleted entities, as <id>.<timestamp>.json
```

All types are in `src/shared/types.ts`. Files are pretty-printed JSON (2 spaces, trailing newline) so diffs
in git stay readable.

### Why one file per item

- Two devices syncing the folder rarely conflict, because an edit touches one small file.
- A broken file loses one item, not the book: `listEntities` skips unreadable files and logs them.
- Chapter text is separate from the meta so typing never rewrites the whole book.

### Ids

- `crypto.randomUUID()` for everything (`newId()` in the renderer, `randomUUID` in main).
- The main process only accepts ids matching `/^[A-Za-z0-9_-]+$/`, which also prevents path traversal.
- Chapter order is the order of `meta.chapters`. Entities are unordered on disk; the UI sorts them
  (characters by name, plan sections by `order`, AI history newest first).

### Field provenance

Every entity has `fieldSources: Record<field, { by: 'user' | 'ai', chapterId?, at }>`. Chapters have
`summarySource` for the summary. This is how the app shows "Filled by AI · from Chapter 4", protects the
user's own summaries, keeps a re-read of an earlier chapter from overwriting later state, and decides what
undo may restore. Any code that changes an entity field must go through `useEntities.update` (which stamps
the source) or keep `fieldSources` correct by hand (`replace`, used only by undo).

### Change tracking for the AI

- `ChapterMeta.textHash`: hash of the plain text at the last save.
- `ChapterMeta.aiReadHash`: hash of the plain text the AI last read.
- `ProjectMeta.aiPending`: chapters changed since their last AI read (end-of-session mode).
- `ai-cache/<id>.txt`: the text itself, to count changed words.

## App settings (not in the book)

`<userData>/settings.json` (`AppSettings`): theme, editor appearance, spelling, grammar server, AI provider
and models, recent books. `<userData>/claude-key.bin`: the encrypted Claude key. On Windows `userData` is
`%APPDATA%/Pen and Paper`. Tests override it with `PEN_USER_DATA`.

Settings that belong to one book (title, author, language, word target, custom words) live in the meta,
so they travel with the folder.

## Compatibility rules

The app must open every book any earlier version created, and must never lose data it doesn't understand.

- **Adding a field**: make it optional in the type or give it a default when loading:
  - meta: `normalizeMeta()` in `electron/project-store.ts`;
  - entities: `newCharacter()` / `newPlanSection()` / … are the defaults, merged under the loaded data by
    `normalize()` in `entities.ts` (so a new field only needs a value in the factory);
  - settings: `DEFAULT_SETTINGS`, merged in `readSettings()` (main) and `useApp.init()` (renderer). Nested
    objects (`ai`, `grammar`) are merged one level deep; add the same for any new nested object.
- **Renaming a field**: read the old name as a fallback in the normalizer (see `synopsis` → `summary`), write
  only the new name.
- **Never remove or repurpose** a field's meaning in place. If a structural change can't be expressed with
  defaults, bump `formatVersion` and write an explicit migration in `normalizeMeta`. Old versions of the app
  should then refuse newer books rather than silently damage them (not implemented yet: add it with the
  first bump).
- **Never hard-delete user files.** Move to `.trash` or rename with a timestamp.
- **Write atomically** with `writeFileAtomic`. Never write a file in place.
- **New folder** in a book: add it to `RESERVED_DIRS` in `project-store.ts` if it should exist from the
  start, and to `ENTITY_KINDS` there and `KINDS` in `entities.ts` if it holds entities.
- Update the folder listing in this file, in the README and in the comment on `ProjectMeta` when the layout
  changes.
