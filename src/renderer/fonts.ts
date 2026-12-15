// Imported manuscript fonts: the list (useFonts) and registering them with the page through the FontFace API,
// so they work offline without any network or file URL.
import { create } from 'zustand'
import type { ImportedFont } from '../shared/fonts'
import { api } from './api'

interface FontsState {
  fonts: ImportedFont[]
  error: string | null
  /** Reads the list from disk and registers any font not registered yet. */
  load(): Promise<void>
  /** Opens the file picker and imports the chosen fonts. Returns the families that are new. */
  importFonts(): Promise<string[]>
  remove(file: string): Promise<void>
}

const registered = new Map<string, FontFace>()

async function register(fonts: ImportedFont[]): Promise<void> {
  for (const f of fonts) {
    if (registered.has(f.file)) continue
    try {
      const data = await api().fonts.read(f.file)
      const face = new FontFace(f.family, new Uint8Array(data), { weight: String(f.weight), style: f.style })
      await face.load()
      document.fonts.add(face)
      registered.set(f.file, face)
    } catch (err) {
      console.error(`Could not load the imported font ${f.file}`, err)
    }
  }
  // Forget fonts that were removed.
  for (const [file, face] of registered) {
    if (!fonts.some((f) => f.file === file)) {
      document.fonts.delete(face)
      registered.delete(file)
    }
  }
}

const message = (err: unknown) => (err as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

export const useFonts = create<FontsState>((set, get) => ({
  fonts: [],
  error: null,
  async load() {
    if (!api().fonts) return // an older background process (stale dev build) has no fonts API
    const fonts = await api().fonts.list()
    await register(fonts)
    set({ fonts })
  },
  async importFonts() {
    set({ error: null })
    const before = new Set(get().fonts.map((f) => f.family))
    try {
      const fonts = await api().fonts.import()
      if (!fonts) return []
      await register(fonts)
      set({ fonts })
      return [...new Set(fonts.map((f) => f.family))].filter((fam) => !before.has(fam))
    } catch (err) {
      set({ error: message(err) })
      return []
    }
  },
  async remove(file) {
    set({ error: null })
    try {
      const fonts = await api().fonts.remove(file)
      await register(fonts)
      set({ fonts })
    } catch (err) {
      set({ error: message(err) })
    }
  }
}))
