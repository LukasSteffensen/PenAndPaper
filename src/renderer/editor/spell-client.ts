// Talks to the spellcheck worker and caches results per word.
import type { SpellLanguage } from '../../shared/types'
import { api } from '../api'
import type { SpellRequest, SpellResponse } from './spell.worker'

type Pending = { resolve: (r: SpellResponse) => void; reject: (e: Error) => void }
type DistributiveOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never

class SpellClient {
  private worker: Worker | null = null
  private nextId = 1
  private pending = new Map<number, Pending>()
  private cache = new Map<string, boolean>()
  private loading: Promise<void> | null = null
  private language: SpellLanguage | null = null
  private listeners = new Set<() => void>()
  /** Words the user chose to ignore during this session. */
  private ignored = new Set<string>()
  ready = false
  enabled = true

  setEnabled(enabled: boolean) {
    if (this.enabled === enabled) return
    this.enabled = enabled
    this.emit()
  }

  private send(msg: DistributiveOmit<SpellRequest, 'id'>): Promise<SpellResponse> {
    if (!this.worker) {
      this.worker = new Worker(new URL('./spell.worker.ts', import.meta.url), { type: 'module' })
      this.worker.onmessage = (e: MessageEvent<SpellResponse>) => {
        const p = this.pending.get(e.data.id)
        if (!p) return
        this.pending.delete(e.data.id)
        if (e.data.type === 'error') p.reject(new Error(e.data.message))
        else p.resolve(e.data)
      }
    }
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.worker!.postMessage({ ...msg, id } as SpellRequest)
    })
  }

  /** Load (or switch to) a language. Safe to call repeatedly. */
  load(lang: SpellLanguage, customWords: string[]): Promise<void> {
    if (this.language === lang && this.loading) return this.loading
    this.language = lang
    this.ready = false
    this.cache.clear()
    this.loading = (async () => {
      const { aff, dic } = await api().dictionary.load(lang)
      if (this.language !== lang) return
      await this.send({ type: 'init', aff, dic, custom: customWords })
      if (this.language !== lang) return
      this.ready = true
      this.cache.clear()
      this.emit()
    })()
    return this.loading
  }

  /** Returns the cached verdict for a word: true = correct, false = misspelled, undefined = unknown yet. */
  peek(word: string): boolean | undefined {
    if (this.ignored.has(word) || this.names.has(word)) return true
    if (word.endsWith("'s") && this.names.has(word.slice(0, -2))) return true
    return this.cache.get(word)
  }

  async check(words: string[]): Promise<void> {
    if (!this.ready) return
    const unknown = [...new Set(words)].filter((w) => !this.cache.has(w))
    if (!unknown.length) return
    const lang = this.language
    const res = await this.send({ type: 'check', words: unknown })
    if (res.type !== 'checked' || lang !== this.language) return
    const bad = new Set(res.misspelled)
    for (const w of unknown) this.cache.set(w, !bad.has(w))
  }

  async suggest(word: string): Promise<string[]> {
    if (!this.ready) return []
    const res = await this.send({ type: 'suggest', word })
    return res.type === 'suggestions' ? res.list : []
  }

  async addWords(words: string[]): Promise<void> {
    await this.send({ type: 'add', words })
    for (const w of words) this.cache.set(w, true)
    this.emit()
  }

  async removeWords(words: string[]): Promise<void> {
    await this.send({ type: 'remove', words })
    for (const w of words) this.cache.delete(w)
    this.emit()
  }

  /** Names from the Characters section: treated as correct without being added to the dictionary file. */
  private names = new Set<string>()

  setKnownNames(words: string[]) {
    const next = new Set(words.map((w) => w.replace(/’/g, "'").replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '')))
    const same = next.size === this.names.size && [...next].every((w) => this.names.has(w))
    if (same) return
    this.names = next
    this.emit()
  }

  ignore(word: string) {
    this.ignored.add(word)
    this.emit()
  }

  /** Subscribe to "dictionary changed" events (loaded, words added). */
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }

  private emit() {
    for (const fn of this.listeners) fn()
  }
}

export const spellClient = new SpellClient()
