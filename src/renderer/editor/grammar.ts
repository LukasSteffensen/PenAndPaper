// Grammar and style checking through a LanguageTool server (local or public), shown as blue underlines.
// Only paragraphs whose text changed are sent, and results are cached per paragraph.
import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { GrammarMatch } from '../../shared/types'
import { api } from '../api'
import { collectTextBlocks } from './textblocks'

export const grammarKey = new PluginKey<DecorationSet>('grammar')

export interface GrammarDecorationSpec {
  kind: 'grammar'
  match: GrammarMatch
}

export type GrammarStatus =
  | { state: 'off' }
  | { state: 'checking' }
  | { state: 'ok'; issues: number }
  | { state: 'error'; message: string }

const MAX_BATCH_CHARS = 15000
const MIN_INTERVAL_MS = 3500 // stay well under the public server's rate limit
const SEPARATOR = '\n\n'

class GrammarClient {
  enabled = false
  serverUrl = ''
  language = 'en-US'
  status: GrammarStatus = { state: 'off' }
  private cache = new Map<string, GrammarMatch[]>()
  private ignoredRules = new Set<string>()
  private listeners = new Set<() => void>()
  private statusListeners = new Set<(s: GrammarStatus) => void>()
  private lastRequest = 0
  private inFlight: Promise<void> | null = null

  configure(enabled: boolean, serverUrl: string, language: string) {
    if (enabled === this.enabled && serverUrl === this.serverUrl && language === this.language) return
    if (serverUrl !== this.serverUrl || language !== this.language) this.cache.clear()
    this.enabled = enabled
    this.serverUrl = serverUrl
    this.language = language
    this.setStatus(enabled ? { state: 'checking' } : { state: 'off' })
    this.emit()
  }

  matchesFor(text: string): GrammarMatch[] | undefined {
    const m = this.cache.get(text)
    return m?.filter((x) => !this.ignoredRules.has(x.ruleId))
  }

  ignoreRule(ruleId: string) {
    this.ignoredRules.add(ruleId)
    this.emit()
  }

  /** Checks every paragraph that isn't cached yet. */
  async checkTexts(texts: string[]): Promise<void> {
    if (this.inFlight) await this.inFlight
    const todo = [...new Set(texts)].filter((t) => t.trim().length > 1 && !this.cache.has(t))
    if (!todo.length) return
    this.inFlight = this.runBatches(todo).finally(() => (this.inFlight = null))
    return this.inFlight
  }

  private async runBatches(todo: string[]) {
    this.setStatus({ state: 'checking' })
    const batches: string[][] = [[]]
    let size = 0
    for (const t of todo) {
      if (size + t.length > MAX_BATCH_CHARS && batches[batches.length - 1].length) {
        batches.push([])
        size = 0
      }
      batches[batches.length - 1].push(t)
      size += t.length + SEPARATOR.length
    }
    for (const batch of batches) {
      const wait = this.lastRequest + MIN_INTERVAL_MS - Date.now()
      if (wait > 0) await new Promise((r) => setTimeout(r, wait))
      if (!this.enabled) return
      this.lastRequest = Date.now()
      const joined = batch.join(SEPARATOR)
      const res = await api().grammar.check(this.serverUrl, joined, this.language)
      if (!res.ok) {
        this.setStatus({ state: 'error', message: res.error ?? 'Unknown error' })
        return
      }
      // Split the matches back onto the paragraphs they belong to.
      let offset = 0
      for (const text of batch) {
        const end = offset + text.length
        const own = res.matches
          .filter((m) => m.offset >= offset && m.offset + m.length <= end)
          .filter((m) => m.issueType !== 'misspelling') // Hunspell handles spelling (and knows your custom words)
          .map((m) => ({ ...m, offset: m.offset - offset }))
        this.cache.set(text, own)
        offset = end + SEPARATOR.length
      }
    }
    this.setStatus({ state: 'ok', issues: 0 })
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }

  onStatus(fn: (s: GrammarStatus) => void) {
    this.statusListeners.add(fn)
    return () => {
      this.statusListeners.delete(fn)
    }
  }

  setStatus(s: GrammarStatus) {
    this.status = s
    for (const fn of this.statusListeners) fn(s)
  }

  private emit() {
    for (const fn of this.listeners) fn()
  }
}

export const grammarClient = new GrammarClient()

export const Grammar = Extension.create({
  name: 'grammar',

  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: grammarKey,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, old) {
            const next = tr.getMeta(grammarKey) as DecorationSet | undefined
            if (next) return next
            return tr.docChanged ? old.map(tr.mapping, tr.doc) : old
          }
        },
        props: {
          decorations: (state) => grammarKey.getState(state)
        },
        view(view) {
          let timer: ReturnType<typeof setTimeout> | undefined
          let destroyed = false

          const render = () => {
            const decorations: Decoration[] = []
            let issues = 0
            for (const block of collectTextBlocks(view.state.doc)) {
              for (const match of grammarClient.matchesFor(block.text) ?? []) {
                const from = block.start + match.offset
                const to = from + match.length
                if (to <= from) continue
                const spec: GrammarDecorationSpec = { kind: 'grammar', match }
                const cls = match.issueType === 'style' || match.issueType === 'typographical' ? 'style-error' : 'grammar-error'
                decorations.push(Decoration.inline(from, to, { class: cls, title: match.message }, spec))
                issues++
              }
            }
            view.dispatch(
              view.state.tr
                .setMeta(grammarKey, DecorationSet.create(view.state.doc, decorations))
                .setMeta('addToHistory', false)
            )
            return issues
          }

          const run = async () => {
            if (destroyed) return
            if (!grammarClient.enabled) {
              view.dispatch(view.state.tr.setMeta(grammarKey, DecorationSet.empty).setMeta('addToHistory', false))
              return
            }
            render() // show cached results right away
            await grammarClient.checkTexts(collectTextBlocks(view.state.doc).map((b) => b.text))
            if (destroyed || !grammarClient.enabled) return
            const issues = render()
            if (grammarClient.status.state !== 'error') grammarClient.setStatus({ state: 'ok', issues })
          }

          const schedule = (delay: number) => {
            clearTimeout(timer)
            timer = setTimeout(run, delay)
          }
          const unsubscribe = grammarClient.subscribe(() => schedule(0))
          schedule(300)

          return {
            update(v, prev) {
              if (!v.state.doc.eq(prev.doc)) schedule(2000)
            },
            destroy() {
              destroyed = true
              clearTimeout(timer)
              unsubscribe()
            }
          }
        }
      })
    ]
  }
})
