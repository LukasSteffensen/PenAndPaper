// In-memory store for world entities (characters now; lore, plan and places later), saved one file per item.
import { create } from 'zustand'
import type { Character, EntityKind, EntityKinds, FieldSource, LoreEntry, Place, PlanSection } from '../shared/types'
import { api } from './api'
import { newId, useApp } from './store'

type Lists = { [K in EntityKind]: EntityKinds[K][] }

interface EntityState extends Lists {
  loadedFor: string | null
  load(projectPath: string): Promise<void>
  clear(): void
  add<K extends EntityKind>(kind: K, entity: EntityKinds[K]): void
  /** Update fields of an entity. Changed fields get a source stamp (who and, for the AI, which chapter). */
  update<K extends EntityKind>(
    kind: K,
    id: string,
    patch: Partial<EntityKinds[K]>,
    source?: Omit<FieldSource, 'at'>
  ): void
  /** Replace a whole entity (used by AI undo to restore fields and their sources). */
  replace<K extends EntityKind>(kind: K, entity: EntityKinds[K]): void
  remove(kind: EntityKind, id: string): Promise<void>
  flush(): Promise<void>
}

const KINDS: EntityKind[] = ['characters', 'plan', 'lore', 'places', 'ai-history']
const SAVE_DELAY = 600
const pending = new Map<string, { kind: EntityKind; id: string }>()
let timer: ReturnType<typeof setTimeout> | undefined

const now = () => new Date().toISOString()

export function newCharacter(name = 'New character'): Character {
  const t = now()
  return {
    id: newId(),
    name,
    aliases: [],
    role: '',
    generalInfo: '',
    equipment: [],
    location: '',
    currentGoal: '',
    goalProgress: '',
    goals: [],
    notes: '',
    createdAt: t,
    updatedAt: t,
    fieldSources: {}
  }
}

const base = () => {
  const t = now()
  return { id: newId(), createdAt: t, updatedAt: t, fieldSources: {} }
}

export const newPlanSection = (title: string, order: number): PlanSection => ({
  ...base(),
  title,
  description: '',
  order,
  beats: []
})

export const newLoreEntry = (category: LoreEntry['category'] = 'Other'): LoreEntry => ({
  ...base(),
  title: 'New entry',
  category,
  content: '',
  tags: []
})

export const newPlace = (name = 'New place', x: number | null = null, y: number | null = null): Place => ({
  ...base(),
  name,
  description: '',
  x,
  y
})

/** Fill in fields missing from older or hand-edited files. */
function normalize<T extends { id?: string; fieldSources?: Record<string, FieldSource> }>(fresh: T, raw: Partial<T>): T {
  return { ...fresh, ...raw, id: raw.id ?? fresh.id, fieldSources: raw.fieldSources ?? {} }
}

export const useEntities = create<EntityState>((set, get) => {
  const saveNow = async () => {
    clearTimeout(timer)
    const project = useApp.getState().project
    if (!project || pending.size === 0) return
    const items = [...pending.values()]
    pending.clear()
    try {
      useApp.getState().setSaveState('saving')
      for (const { kind, id } of items) {
        const entity = (get()[kind] as { id: string }[]).find((e) => e.id === id)
        if (entity) await api().entities.write(project.path, kind, entity as EntityKinds[typeof kind])
      }
      useApp.getState().setSaveState('saved')
    } catch (err) {
      for (const it of items) pending.set(`${it.kind}:${it.id}`, it)
      useApp.getState().setSaveState('error', (err as Error).message)
    }
  }

  const schedule = (kind: EntityKind, id: string) => {
    pending.set(`${kind}:${id}`, { kind, id })
    useApp.getState().setSaveState('unsaved')
    clearTimeout(timer)
    timer = setTimeout(saveNow, SAVE_DELAY)
  }

  return {
    characters: [],
    plan: [],
    lore: [],
    places: [],
    'ai-history': [],
    loadedFor: null,

    async load(projectPath) {
      const lists: Partial<Lists> = {}
      for (const kind of KINDS) lists[kind] = (await api().entities.list(projectPath, kind)) as never
      lists.characters = (lists.characters ?? []).map((c) => normalize(newCharacter(), c)).sort((a, b) => a.name.localeCompare(b.name))
      lists.plan = (lists.plan ?? []).map((p) => normalize(newPlanSection('', 0), p)).sort((a, b) => a.order - b.order)
      lists.lore = (lists.lore ?? []).map((l) => normalize(newLoreEntry(), l))
      lists.places = (lists.places ?? []).map((p) => normalize(newPlace(), p))
      lists['ai-history'] = (lists['ai-history'] ?? []).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      set({ ...(lists as Lists), loadedFor: projectPath })
    },

    clear() {
      pending.clear()
      set({ characters: [], plan: [], lore: [], places: [], 'ai-history': [], loadedFor: null })
    },

    add(kind, entity) {
      set({ [kind]: [...get()[kind], entity] } as Partial<EntityState>)
      schedule(kind, entity.id)
    },

    update(kind, id, patch, source = { by: 'user' }) {
      const at = now()
      const list = get()[kind] as EntityKinds[typeof kind][]
      set({
        [kind]: list.map((e) => {
          if (e.id !== id) return e
          const fieldSources = { ...e.fieldSources }
          for (const key of Object.keys(patch)) fieldSources[key] = { ...source, at }
          return { ...e, ...patch, fieldSources, updatedAt: at }
        })
      } as Partial<EntityState>)
      schedule(kind, id)
    },

    replace(kind, entity) {
      set({
        [kind]: (get()[kind] as { id: string }[]).map((e) => (e.id === entity.id ? entity : e))
      } as Partial<EntityState>)
      schedule(kind, entity.id)
    },

    async remove(kind, id) {
      const project = useApp.getState().project
      pending.delete(`${kind}:${id}`)
      set({ [kind]: (get()[kind] as { id: string }[]).filter((e) => e.id !== id) } as Partial<EntityState>)
      if (project) await api().entities.remove(project.path, kind, id)
    },

    flush: saveNow
  }
})
