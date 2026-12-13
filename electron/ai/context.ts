// Pure helpers that decide what the AI reader is shown and how its answer is merged. No I/O.
import type { AiReadResult, Character, LoreEntry, Place } from '../../src/shared/types'

export const RECENT_SUMMARIES = 20

export const firstSentence = (s: string) => {
  const m = s.trim().match(/^.*?[.!?](\s|$)/)
  return (m ? m[0] : s).trim().slice(0, 200)
}

export const firstName = (name: string) => {
  const first = name.trim().split(/\s+/)[0] ?? ''
  return first.length >= 3 ? first : ''
}

/** Returns a function that tells whether any of the given names appears in the text as a whole word. */
export function mentionChecker(text: string) {
  const lower = text.toLowerCase()
  return (names: string[]) =>
    names.some((n) => {
      const needle = n.trim().toLowerCase()
      if (needle.length < 2) return false
      let i = lower.indexOf(needle)
      while (i !== -1) {
        const before = lower[i - 1]
        const after = lower[i + needle.length]
        if ((!before || !/[\p{L}\p{N}]/u.test(before)) && (!after || !/[\p{L}\p{N}]/u.test(after))) return true
        i = lower.indexOf(needle, i + 1)
      }
      return false
    })
}

const norm = (s: string) => s.trim().toLowerCase()
const appendText = (old: string, add: string) => {
  if (!old.trim()) return add
  if (old.includes(add.trim())) return old
  return `${old.trim()}\n\n${add.trim()}`
}

/**
 * Items the model only saw by name may come back with partial text. Resolve them to the existing item and
 * append the new text instead of replacing what's there, so nothing you (or an earlier read) wrote is lost.
 */
export function protectUnseenText(
  result: AiReadResult,
  sentInFull: Set<string>,
  existing: { characters: Character[]; lore: LoreEntry[]; places: Place[] }
): AiReadResult {
  return {
    ...result,
    characters: result.characters.map((u) => {
      const e = existing.characters.find(
        (c) => c.id === u.id || [c.name, ...c.aliases].some((n) => norm(n) === norm(u.name))
      )
      if (!e || sentInFull.has(e.id)) return u
      return { ...u, id: e.id, generalInfo: u.generalInfo ? appendText(e.generalInfo, u.generalInfo) : null }
    }),
    lore: result.lore.map((u) => {
      const e = existing.lore.find((l) => l.id === u.id || norm(l.title) === norm(u.title))
      if (!e || sentInFull.has(e.id)) return u
      return { ...u, id: e.id, content: u.content ? appendText(e.content, u.content) : null }
    }),
    places: result.places.map((u) => {
      const e = existing.places.find((p) => p.id === u.id || norm(p.name) === norm(u.name))
      if (!e || sentInFull.has(e.id)) return u
      return { ...u, id: e.id, description: u.description ? appendText(e.description, u.description) : null }
    })
  }
}

