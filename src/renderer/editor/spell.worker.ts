/// <reference lib="webworker" />
// Runs Hunspell (via nspell) off the main thread so typing never stutters.
import nspell from 'nspell'
import { rankSuggestions } from './rank'

type NSpellInstance = ReturnType<typeof nspell>
let speller: NSpellInstance | null = null

export type SpellRequest =
  | { type: 'init'; id: number; aff: string; dic: string; custom: string[] }
  | { type: 'check'; id: number; words: string[] }
  | { type: 'suggest'; id: number; word: string }
  | { type: 'add'; id: number; words: string[] }
  | { type: 'remove'; id: number; words: string[] }

export type SpellResponse =
  | { type: 'ready'; id: number }
  | { type: 'checked'; id: number; misspelled: string[] }
  | { type: 'suggestions'; id: number; list: string[] }
  | { type: 'ok'; id: number }
  | { type: 'error'; id: number; message: string }

const post = (msg: SpellResponse) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg)

self.onmessage = (event: MessageEvent<SpellRequest>) => {
  const msg = event.data
  try {
    switch (msg.type) {
      case 'init':
        speller = nspell({ aff: msg.aff, dic: msg.dic })
        for (const w of msg.custom) speller.add(w)
        post({ type: 'ready', id: msg.id })
        break
      case 'check': {
        const s = speller
        const misspelled = s ? msg.words.filter((w) => !s.correct(w)) : []
        post({ type: 'checked', id: msg.id, misspelled })
        break
      }
      case 'suggest':
        post({ type: 'suggestions', id: msg.id, list: speller ? rankSuggestions(msg.word, speller.suggest(msg.word)).slice(0, 7) : [] })
        break
      case 'add':
        for (const w of msg.words) speller?.add(w)
        post({ type: 'ok', id: msg.id })
        break
      case 'remove':
        for (const w of msg.words) speller?.remove(w)
        post({ type: 'ok', id: msg.id })
        break
    }
  } catch (err) {
    post({ type: 'error', id: msg.id, message: (err as Error).message })
  }
}
