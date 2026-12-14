// Applies what the AI reader found to the side sections, and undoes it again.
//
// This is the only place AI output turns into changes. It can touch characters, lore, places, outline
// beats and the chapter summary. It has no access to chapter text and never calls the chapter API.
import type {
  AiChange,
  AiReadResult,
  AiRun,
  Character,
  EntityKind,
  EntityKinds,
  FieldSource,
  LoreEntry,
  Place
} from '../../shared/types'
import { mergeGoalUpdates } from '../../shared/goals'
import { newCharacter, newLoreEntry, newPlace, useEntities } from '../entities'
import { newId, useApp } from '../store'

/** Fields that describe "the state right now". A read of an earlier chapter must not overwrite a later one. */
const CURRENT_STATE_FIELDS = new Set(['location', 'equipment', 'currentGoal', 'goalProgress'])

const norm = (s: string) => s.trim().toLowerCase()
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

function chapterIndex(id: string | undefined): number {
  const chapters = useApp.getState().project?.meta.chapters ?? []
  return id ? chapters.findIndex((c) => c.id === id) : -1
}

type Patchable = { id: string; fieldSources: Record<string, FieldSource> }

export function applyAiResult(chapterId: string, result: AiReadResult): AiChange[] {
  const entities = useEntities.getState()
  const changes: AiChange[] = []
  const source = { by: 'ai' as const, chapterId }
  const thisIndex = chapterIndex(chapterId)

  /** Update the given fields of an entity where they differ, recording each change. */
  function patch<K extends EntityKind>(
    kind: K,
    entity: EntityKinds[K] & Patchable,
    label: string,
    fields: Record<string, unknown>,
    created: boolean
  ) {
    const updates: Record<string, unknown> = {}
    for (const [field, value] of Object.entries(fields)) {
      if (value === null || value === undefined) continue
      if (typeof value === 'string' && !value.trim() && !created) continue
      const before = (entity as unknown as Record<string, unknown>)[field]
      if (same(before, value)) continue
      if (!created && CURRENT_STATE_FIELDS.has(field)) {
        const prev = entity.fieldSources[field]
        if (prev?.chapterId && chapterIndex(prev.chapterId) > thisIndex) continue
      }
      updates[field] = value
      changes.push({ kind, id: entity.id, label, field, before, after: value, created, beforeSource: entity.fieldSources[field] })
    }
    if (Object.keys(updates).length) entities.update(kind, entity.id, updates as Partial<EntityKinds[K]>, source)
  }

  // Characters
  for (const c of result.characters) {
    if (!c.name.trim()) continue
    const all = useEntities.getState().characters
    let existing: Character | undefined = c.id ? all.find((x) => x.id === c.id) : undefined
    existing ??= all.find((x) => [x.name, ...x.aliases].some((n) => norm(n) === norm(c.name)))
    const created = !existing
    if (!existing) {
      existing = newCharacter(c.name.trim())
      entities.add('characters', existing)
      changes.push({ kind: 'characters', id: existing.id, label: existing.name, field: 'created', before: null, after: existing.name, created: true })
    }
    const { id: _id, name: _name, goals: goalUpdates, ...fields } = c
    // Goals are merged step by step instead of replaced, so your own steps and statuses are never lost.
    const goals = goalUpdates?.length
      ? mergeGoalUpdates(existing.goals ?? [], goalUpdates, chapterId, (id) => chapterIndex(id), newId)
      : undefined
    patch('characters', existing, existing.name, { ...fields, goals: goals === existing.goals ? undefined : goals }, created)
  }

  // Lore
  for (const l of result.lore) {
    if (!l.title.trim()) continue
    const all = useEntities.getState().lore
    let existing: LoreEntry | undefined = l.id ? all.find((x) => x.id === l.id) : undefined
    existing ??= all.find((x) => norm(x.title) === norm(l.title))
    const created = !existing
    if (!existing) {
      existing = { ...newLoreEntry(l.category), title: l.title.trim() }
      entities.add('lore', existing)
      changes.push({ kind: 'lore', id: existing.id, label: existing.title, field: 'created', before: null, after: existing.title, created: true })
    }
    patch('lore', existing, existing.title, { content: l.content, tags: l.tags, category: created ? undefined : l.category }, created)
  }

  // Places (new places are listed on the Map page without a pin, ready for you to place)
  for (const p of result.places) {
    if (!p.name.trim()) continue
    const all = useEntities.getState().places
    let existing: Place | undefined = p.id ? all.find((x) => x.id === p.id) : undefined
    existing ??= all.find((x) => norm(x.name) === norm(p.name))
    const created = !existing
    if (!existing) {
      existing = newPlace(p.name.trim())
      entities.add('places', existing)
      changes.push({ kind: 'places', id: existing.id, label: existing.name, field: 'created', before: null, after: existing.name, created: true })
    }
    patch('places', existing, existing.name, { description: p.description }, created)
  }

  // Outline beats that happened in this chapter
  const happened = new Set(result.beatsHappened)
  for (const section of useEntities.getState().plan) {
    if (!section.beats.some((b) => happened.has(b.id) && b.status === 'planned')) continue
    const beats = section.beats.map((b) =>
      happened.has(b.id) && b.status === 'planned'
        ? { ...b, status: 'written' as const, chapterIds: b.chapterIds.includes(chapterId) ? b.chapterIds : [...b.chapterIds, chapterId] }
        : b
    )
    changes.push({ kind: 'plan', id: section.id, label: section.title, field: 'beats', before: section.beats, after: beats })
    entities.update('plan', section.id, { beats }, source)
  }

  // Chapter summary: filled in when empty or last written by the AI, never over your own summary.
  const chapter = useApp.getState().project?.meta.chapters.find((c) => c.id === chapterId)
  const summary = result.chapterSummary.trim()
  if (chapter && summary && summary !== chapter.summary && (!chapter.summary.trim() || chapter.summarySource?.by === 'ai')) {
    changes.push({ kind: 'chapter', id: chapterId, label: chapter.title, field: 'summary', before: chapter.summary, after: summary, beforeSource: chapter.summarySource })
    useApp.getState().updateChapter(chapterId, {
      summary,
      summarySource: { by: 'ai', chapterId, at: new Date().toISOString() }
    })
  }

  return changes
}

export function recordRun(chapterId: string, model: string, changes: AiChange[], costUsd?: number): AiRun {
  const t = new Date().toISOString()
  const chapter = useApp.getState().project?.meta.chapters.find((c) => c.id === chapterId)
  const run: AiRun = {
    id: newId(),
    createdAt: t,
    updatedAt: t,
    fieldSources: {},
    chapterId,
    chapterTitle: chapter?.title ?? 'Chapter',
    provider: useApp.getState().settings.ai.provider,
    model,
    changes,
    undone: false,
    ...(costUsd !== undefined ? { costUsd } : {})
  }
  useEntities.getState().add('ai-history', run)
  return run
}

/**
 * Undo a run. Fields you have edited since are left alone.
 * Returns how many changes were skipped for that reason.
 */
export async function undoRun(run: AiRun): Promise<number> {
  const entities = useEntities.getState()
  let skipped = 0
  for (const ch of [...run.changes].reverse()) {
    if (ch.kind === 'chapter') {
      const chapter = useApp.getState().project?.meta.chapters.find((c) => c.id === ch.id)
      if (!chapter || chapter.summary !== ch.after) {
        skipped++
        continue
      }
      useApp.getState().updateChapter(ch.id, { summary: String(ch.before ?? ''), summarySource: ch.beforeSource })
      continue
    }
    const list = useEntities.getState()[ch.kind] as unknown as (Patchable & Record<string, unknown>)[]
    const entity = list.find((e) => e.id === ch.id)
    if (!entity) continue
    if (ch.field === 'created') {
      await entities.remove(ch.kind, ch.id)
      continue
    }
    if (!same(entity[ch.field], ch.after)) {
      skipped++
      continue
    }
    const fieldSources = { ...entity.fieldSources }
    if (ch.beforeSource) fieldSources[ch.field] = ch.beforeSource
    else delete fieldSources[ch.field]
    entities.replace(ch.kind, { ...entity, [ch.field]: ch.before, fieldSources } as never)
  }
  entities.update('ai-history', run.id, { undone: true })
  return skipped
}
