/**
 * Rough size of a change between two versions of a text, in words: words added plus words removed,
 * counted as a bag of words (so moving a sentence counts little, rewriting it counts fully).
 */
export function changedWordCount(before: string, after: string): number {
  const bag = (t: string) => {
    const m = new Map<string, number>()
    for (const w of t.toLowerCase().match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) ?? []) m.set(w, (m.get(w) ?? 0) + 1)
    return m
  }
  const a = bag(before)
  const b = bag(after)
  let added = 0
  let removed = 0
  for (const [w, n] of b) added += Math.max(0, n - (a.get(w) ?? 0))
  for (const [w, n] of a) removed += Math.max(0, n - (b.get(w) ?? 0))
  return Math.max(added, removed)
}
