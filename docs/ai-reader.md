# The AI reader

The AI reader reads chapters and keeps the side sections up to date: characters, lore, places, outline beats
and chapter summaries. It uses Claude (the user's own API key) or a local Ollama model.

## The rule that overrides everything

**The AI only reads the manuscript. It never writes, rewrites or suggests changes to the book text.**

This is a product promise, and it is enforced in code at four layers. Keep every one of them:

1. `electron/ai/*` imports only *read* functions (`openProject`, `readChapter`, `listEntities`). It does not
   import `fs`. A unit test greps these files for write calls and `fs` imports and fails if it finds any.
2. The model must answer in `AiReadSchema` (`electron/ai/schema.ts`): `chapterSummary`, `characters`, `lore`,
   `places`, `beatsHappened`. There is no field for manuscript text. A test pins the exact top-level keys.
   Every answer is parsed with zod again after the provider, so extra fields are dropped.
3. `src/renderer/ai/apply.ts` is the only code that turns AI output into changes. It touches entities and the
   chapter summary through the stores, never `api().chapter`, the editor or TipTap. A test greps for that.
4. The e2e test checks a chapter file is byte-for-byte unchanged after an AI read.

The system prompt also tells the model never to write, critique or suggest. The prompt is a courtesy; the
code layers are the guarantee. Never add a feature that sends AI output into the editor or a chapter file.

## Flow of one read

```
Renderer                                           Main process
────────                                           ────────────
readChapters([id])  ─► queue in useAi
drain():
  flushAll()            (reader reads saved files)
  api().ai.readChapter ───────────────────────────► aiReadChapter()  (electron/ai/reader.ts)
                                                     gatherContext(): meta, chapter text, entities (read-only)
                                                     readWithClaude() | readWithOllama()
                                                     AiReadSchema.parse()
                                                     protectUnseenText()
                                                    ◄─ { result, textHash, model, usage, costUsd }
                                                     rememberReadText() → ai-cache/<id>.txt
  applyAiResult(id, result) → AiChange[]
  updateChapter(id, { aiReadHash: textHash, textHash })
  remove id from meta.aiPending
  recordRun() → ai-history/<runId>.json
  status = done
```

The queue reads chapters one at a time in the order given and stops at the first error (and clears the
queue), so a bad key or a down server produces one message, not twenty.

## When reads happen

- **Manual (default)**: "Read with AI" in the editor toolbar, on a chapter row, on an overview card
  (`AiChapterButton`), or on the AI reader page: this chapter, changed chapters, or everything. Whole-book
  reads show the number of requests and a cost estimate and ask for confirmation first.
- **End of session (optional)**, `settings.ai.autoMode === 'session'`:
  - Every chapter save calls `noteChapterSaved(id, textHash)`. If the hash differs from `aiReadHash`, the
    chapter is added to `meta.aiPending` (persisted in the book file, so it survives closing the app).
  - After `SESSION_IDLE_MS` (10 minutes) without a save, and when a book is next opened, `endSession()` runs:
    for each pending chapter it asks main for `changedWords` (bag-of-words diff between the saved text and
    `ai-cache/<id>.txt`) and reads those with at least `minChangedWords` (default 200), in book order.
  - Chapters under the threshold stay pending, so small edits add up across sessions.
- Closing the book cancels queued reads and the idle timer (`cancelAutoReads`).

## Chapter AI state

`chapterAiState()` in `ai/runner.ts`, shown by `AiChapterButton` and the overview filter:

| State | Meaning |
| --- | --- |
| `never` | No `aiReadHash` yet |
| `changed` | `textHash` (updated on every save) differs from `aiReadHash` |
| `current` | Hashes match |
| `off` | Provider is off |

`hashText` is FNV-1a over the plain text plus its length. It is for change detection only, not security.

## What the model is sent (keeping long books cheap)

`gatherContext()` builds one user message per read:

- Book title and language.
- **Summaries of earlier chapters**: the last `RECENT_SUMMARIES` (20) in full, older ones by first sentence.
- **Current notes as JSON, split in two**:
  - *In full*: characters the chapter mentions by name, alias or first name (whole-word match, see
    `shared/mentions.ts`), plus characters that were updated from the previous chapter; lore entries whose
    title or a tag is mentioned; places whose name is mentioned.
  - *Roster only* (`otherCharacters`, `otherLore`, `otherPlaces`): id and name, so the model can reuse ids
    instead of creating duplicates.
- The outline: planned beats only, with ids.
- The chapter text inside `<chapter>` tags.

The system prompt is fixed and marked `cache_control: ephemeral`, so repeated reads hit the prompt cache.
Cost per read therefore stays roughly flat as the book grows.

## Merging the answer

**In main, `protectUnseenText()`** (`electron/ai/context.ts`): an item the model only saw by name may come
back with partial text. It is resolved to the existing item (by id, or by name/alias/title,
case-insensitive), and its long text fields (`generalInfo`, `goalProgress`, lore `content`, place
`description`) are *appended* to the existing text rather than replacing it.

**In the renderer, `applyAiResult()`** (`src/renderer/ai/apply.ts`):

- Resolve each character / lore entry / place by id, then by name (characters also by alias). Create it if
  none matches. New places have no pin (`x = y = null`) and show up on the Map page for placing.
- For each field: skip `null`, skip empty strings on existing items, skip values equal to what is there.
- **Current-state fields** (`location`, `equipment`, `currentGoal`, `goalProgress`) are not overwritten if the
  field was last set by the AI from a *later* chapter. Re-reading chapter 3 must not move a character back.
- **Goals** (`mergeGoalUpdates` in `shared/goals.ts`): each character may return goal updates with at most one
  step from this chapter and a status. Goals match by id, then title, else are created. A re-read of a chapter
  replaces only the AI's own steps from that chapter; your steps are never touched. The status changes only if
  you haven't set it yourself (`statusBy`) and no step comes from a later chapter. The whole `goals` list is
  recorded as one `AiChange`, so undo restores it only if you haven't edited the goals since.
- Lore category is only set on creation.
- Planned beats listed in `beatsHappened` become `written` and get the chapter linked.
- **Chapter summary** is written only if it is empty or was last written by the AI. Once the user edits it,
  `summarySource` is cleared and the AI never touches it again.
- Every change is stamped `fieldSources[field] = { by: 'ai', chapterId, at }` (shown as "Filled by AI") and
  recorded as an `AiChange` with `before`, `after` and `beforeSource`.

## History and undo

- Each read is saved as an `AiRun` in `ai-history/<id>.json`: chapter, provider, model, all changes, cost.
- The AI reader page lists runs; "Undo" calls `undoRun()`, which walks the changes in reverse:
  - created items are removed (to `.trash`);
  - a field is restored (value and source) **only if it still equals what the AI wrote**. If the user edited
    it since, it is left alone and counted as skipped;
  - the summary is restored the same way.
- The run is marked `undone: true`, not deleted.

## Providers

| | Claude | Ollama |
| --- | --- | --- |
| Where | `readWithClaude` | `readWithOllama` |
| Transport | `@anthropic-ai/sdk`, `client.messages.parse` | `net.fetch` POST `<url>/api/chat` |
| Structured output | `output_config.format: zodOutputFormat(AiReadSchema)`, effort `medium`, `max_tokens` 16000 | `format: z.toJSONSchema(AiReadSchema)`, temperature 0, `num_ctx` picked per chapter, up to `ai.ollamaContext` (default 32768) |
| Key | `safeStorage`-encrypted file in userData (env `PEN_TEST_CLAUDE_KEY` in tests) | none |
| Cost | From reported usage via `usageCost()` | free |

**Ollama context size** (`src/shared/ollama.ts`): the user picks the *largest* size their PC handles (8k, 16k,
32k or 64k; `normalizeOllamaContext` gives old settings the 32k default). Each read uses the smallest offered
size the prompt fits in, up to that limit (`pickOllamaContext`), so short chapters stay fast. The prompt is
estimated at about 3 characters per token, plus 4096 tokens for the answer. Ollama silently cuts the *start*
of a prompt that is longer than `num_ctx`, which would drop the system prompt and its hard rules, so a chapter
that doesn't fit within the limit is refused with a message naming the size it needs.

Errors are translated into sentences a writer can act on (key rejected, rate limited, can't reach,
answer cut off, unreadable answer). `stop_reason: 'refusal'` and `'max_tokens'` are handled explicitly.

The default model is set in `DEFAULT_SETTINGS.ai.claudeModel`. Prices live in `src/shared/pricing.ts`
(`CLAUDE_PRICES`, USD per million tokens; cache writes 1.25×, reads 0.1× input). When a model is added or
prices change, update that table: unknown models fall back to Opus prices. Check current model ids and
prices on the web before changing them; don't rely on memory.

## Cost display

- **Estimate** before reading (`estimateCost`): about `words × 1.4 + 8000` input tokens and 4000 output
  tokens per chapter, priced with the selected model. It is a rough guess and labelled as one.
- **Actual** cost per read from token usage, stored on the run, summed in `useAi.sessionCostUsd` and shown
  on the AI reader page and in the status bar.

## Changing the AI reader safely

- Adding a field the AI may fill: add it to the type in `shared/types.ts`, to `AiReadSchema` with a
  `.describe()`, to the notes JSON in `gatherContext`, to `protectUnseenText` if it is long free text, to
  `applyAiResult`, and to `CURRENT_STATE_FIELDS` if it describes "state at the end of the chapter". Add a test
  in `tests/ai.test.ts`. Update the "output schema" test only for new top-level keys, and never add one that
  carries manuscript text.
- Changing the prompt: keep the "Hard rules" block. Keep instructions that depend on the JSON shape in step
  with `gatherContext`.
- Anything that writes must live in the renderer (`apply.ts`) through the stores, never in `electron/ai/`.
