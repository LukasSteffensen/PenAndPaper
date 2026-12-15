import { create } from 'zustand'
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type ChapterMeta,
  type OpenedProject,
  type ProjectMeta
} from '../shared/types'
import { api } from './api'
import type { ModuleId } from './modules/registry'

export type SaveState = 'saved' | 'saving' | 'unsaved' | 'error'

interface AppState {
  settings: AppSettings
  settingsLoaded: boolean
  project: OpenedProject | null
  module: ModuleId
  activeChapterId: string | null
  saveState: SaveState
  saveError: string | null
  /** Book word count when the project was opened, for the session counter. */
  sessionStartWords: number
  focusMode: boolean
  settingsOpen: boolean
  /** Settings section to scroll to when the dialog opens (e.g. 'page'). */
  settingsSection: string | null
  /** The Ctrl+K command palette. */
  paletteOpen: boolean
  /** Character to show when the Characters page opens. */
  focusCharacterId: string | null
  /** Lore entry or place to show when the Lore or Map page opens (from the command palette). */
  focusLoreId: string | null
  focusPlaceId: string | null

  init(): Promise<void>
  updateSettings(patch: Partial<AppSettings>): void
  openProject(p: OpenedProject): void
  closeProject(): Promise<void>
  setModule(m: ModuleId): void
  openCharacter(id: string): void
  openLore(id: string): void
  openPlace(id: string): void
  setFocusMode(on: boolean): void
  setSettingsOpen(open: boolean, section?: string): void
  setPaletteOpen(open: boolean): void
  updateMeta(fn: (m: ProjectMeta) => ProjectMeta): void
  updateChapter(id: string, patch: Partial<ChapterMeta>): void
  selectChapter(id: string): Promise<void>
  addChapter(afterId?: string): string
  deleteChapter(id: string): Promise<void>
  moveChapter(fromIndex: number, toIndex: number): void
  setSaveState(s: SaveState, error?: string): void
  registerFlush(fn: () => Promise<void>): () => void
  flushAll(): Promise<void>
}

const flushers = new Set<() => Promise<void>>()
/** Set by the AI runner to cancel pending automatic reads (avoids a circular import). */
export let onCloseProject: (() => void) | undefined
export const setOnCloseProject = (fn: () => void) => (onCloseProject = fn)
let metaTimer: ReturnType<typeof setTimeout> | undefined
let metaDirty = false

export const newId = () => crypto.randomUUID()

export const useApp = create<AppState>((set, get) => {
  const saveMetaNow = async () => {
    clearTimeout(metaTimer)
    const p = get().project
    if (!p || !metaDirty) return
    metaDirty = false
    try {
      set({ saveState: 'saving' })
      await api().project.saveMeta(p.path, p.meta)
      set({ saveState: 'saved', saveError: null })
    } catch (err) {
      metaDirty = true
      set({ saveState: 'error', saveError: (err as Error).message })
    }
  }

  const scheduleMetaSave = () => {
    metaDirty = true
    set({ saveState: 'unsaved' })
    clearTimeout(metaTimer)
    metaTimer = setTimeout(saveMetaNow, 600)
  }

  const persistSettings = (s: AppSettings) => api().settings.set(s).catch(console.error)

  return {
    settings: DEFAULT_SETTINGS,
    settingsLoaded: false,
    project: null,
    module: 'manuscript',
    activeChapterId: null,
    saveState: 'saved',
    saveError: null,
    sessionStartWords: 0,
    focusMode: false,
    settingsOpen: false,
    settingsSection: null,
    paletteOpen: false,
    focusCharacterId: null,
    focusLoreId: null,
    focusPlaceId: null,

    async init() {
      const raw = await api().settings.get()
      // Fill in anything missing, e.g. when an older background process sends older settings.
      const settings: AppSettings = {
        ...DEFAULT_SETTINGS,
        ...raw,
        ai: { ...DEFAULT_SETTINGS.ai, ...(raw?.ai ?? {}) },
        grammar: { ...DEFAULT_SETTINGS.grammar, ...(raw?.grammar ?? {}) },
        page: { ...DEFAULT_SETTINGS.page, ...(raw?.page ?? {}) }
      }
      set({ settings, settingsLoaded: true })
    },

    updateSettings(patch) {
      const settings = { ...get().settings, ...patch }
      set({ settings })
      persistSettings(settings)
    },

    openProject(p) {
      const recent = [
        { path: p.path, title: p.meta.title, openedAt: new Date().toISOString() },
        ...get().settings.recentProjects.filter((r) => r.path !== p.path)
      ].slice(0, 10)
      get().updateSettings({ recentProjects: recent })
      set({
        project: p,
        module: 'manuscript',
        activeChapterId: p.meta.chapters[0]?.id ?? null,
        sessionStartWords: p.meta.chapters.reduce((n, c) => n + c.wordCount, 0),
        saveState: 'saved',
        saveError: null
      })
    },

    async closeProject() {
      await get().flushAll()
      onCloseProject?.()
      set({ project: null, activeChapterId: null })
    },

    setModule: (module) => set({ module }),
    openCharacter: (id) => set({ module: 'characters', focusCharacterId: id }),
    openLore: (id) => set({ module: 'lore', focusLoreId: id }),
    openPlace: (id) => set({ module: 'map', focusPlaceId: id }),
    setFocusMode: (focusMode) => set({ focusMode }),
    setSettingsOpen: (settingsOpen, section) => set({ settingsOpen, settingsSection: section ?? null }),
    setPaletteOpen: (paletteOpen) => set({ paletteOpen }),

    updateMeta(fn) {
      const p = get().project
      if (!p) return
      const meta = { ...fn(p.meta), updatedAt: new Date().toISOString() }
      set({ project: { ...p, meta } })
      scheduleMetaSave()
    },

    updateChapter(id, patch) {
      get().updateMeta((m) => ({
        ...m,
        chapters: m.chapters.map((c) => (c.id === id ? { ...c, ...patch, updatedAt: new Date().toISOString() } : c))
      }))
    },

    async selectChapter(id) {
      if (get().activeChapterId === id && get().module === 'manuscript') return
      await get().flushAll()
      set({ activeChapterId: id, module: 'manuscript' })
    },

    addChapter(afterId) {
      const now = new Date().toISOString()
      const id = newId()
      get().updateMeta((m) => {
        const chapter: ChapterMeta = {
          id,
          title: `Chapter ${m.chapters.length + 1}`,
          summary: '',
          notes: '',
          status: 'draft',
          wordCount: 0,
          createdAt: now,
          updatedAt: now
        }
        const chapters = [...m.chapters]
        const idx = afterId ? chapters.findIndex((c) => c.id === afterId) : -1
        chapters.splice(idx === -1 ? chapters.length : idx + 1, 0, chapter)
        return { ...m, chapters }
      })
      return id
    },

    async deleteChapter(id) {
      const p = get().project
      if (!p) return
      await get().flushAll()
      const idx = p.meta.chapters.findIndex((c) => c.id === id)
      get().updateMeta((m) => ({ ...m, chapters: m.chapters.filter((c) => c.id !== id) }))
      await api().chapter.remove(p.path, id)
      if (get().activeChapterId === id) {
        const rest = get().project!.meta.chapters
        set({ activeChapterId: rest[Math.min(idx, rest.length - 1)]?.id ?? null })
      }
      await saveMetaNow()
    },

    moveChapter(from, to) {
      get().updateMeta((m) => {
        const chapters = [...m.chapters]
        const [moved] = chapters.splice(from, 1)
        chapters.splice(to, 0, moved)
        return { ...m, chapters }
      })
    },

    setSaveState: (saveState, error) => set({ saveState, saveError: error ?? null }),

    registerFlush(fn) {
      flushers.add(fn)
      return () => flushers.delete(fn)
    },

    async flushAll() {
      for (const fn of [...flushers]) await fn()
      await saveMetaNow()
    }
  }
})

export const totalWords = (meta: ProjectMeta) => meta.chapters.reduce((n, c) => n + c.wordCount, 0)
