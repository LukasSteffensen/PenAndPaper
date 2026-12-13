// In-memory store for world entities (characters now; lore, plan and places later), saved one file per item.
import { create } from 'zustand'
import type { Character, EntityKind, EntityKinds, FieldSource } from '../shared/types'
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
  remove(kind: EntityKind, id: string): Promise<void>
  flush(): Promise<void>
}

const KINDS: EntityKind[] = ['characters']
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
    notes: '',
    createdAt: t,
    updatedAt: t,
    fieldSources: {}
  }
}

/** Fill in fields missing from older or hand-edited files. */
function normalizeCharacter(raw: Partial<Character>): Character {
  return { ...newCharacter(), ...raw, id: raw.id ?? newId(), fieldSources: raw.fieldSources ?? {} } as Character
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
    loadedFor: null,

    async load(projectPath) {
      const lists: Partial<Lists> = {}
      for (const kind of KINDS) lists[kind] = (await api().entities.list(projectPath, kind)) as never
      lists.characters = (lists.characters ?? []).map(normalizeCharacter).sort((a, b) => a.name.localeCompare(b.name))
      set({ ...(lists as Lists), loadedFor: projectPath })
    },

    clear() {
      pending.clear()
      set({ characters: [], loadedFor: null })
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

    async remove(kind, id) {
      const project = useApp.getState().project
      pending.delete(`${kind}:${id}`)
      set({ [kind]: (get()[kind] as { id: string }[]).filter((e) => e.id !== id) } as Partial<EntityState>)
      if (project) await api().entities.remove(project.path, kind, id)
    },

    flush: saveNow
  }
})
