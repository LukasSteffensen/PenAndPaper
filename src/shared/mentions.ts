// Finding names in chapter text. Pure, shared by the AI reader and the editor sidebar.

export const firstName = (name: string) => {
  const first = name.trim().split(/\s+/)[0] ?? ''
  return first.length >= 3 ? first : ''
}

const isWordChar = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c)

/** Start positions of whole-word matches of `needle` (already lower case) in `lower`. */
function wholeWordHits(lower: string, needle: string): number[] {
  const hits: number[] = []
  if (needle.length < 2) return hits
  let i = lower.indexOf(needle)
  while (i !== -1) {
    if (!isWordChar(lower[i - 1]) && !isWordChar(lower[i + needle.length])) hits.push(i)
    i = lower.indexOf(needle, i + 1)
  }
  return hits
}

/** Returns a function that tells whether any of the given names appears in the text as a whole word. */
export function mentionChecker(text: string) {
  const lower = text.toLowerCase()
  return (names: string[]) => names.some((n) => wholeWordHits(lower, n.trim().toLowerCase()).length > 0)
}

/** How often any of the names appears in the text as a whole word. Overlapping names ("Mira Vale", "Mira") count once. */
export function countMentions(text: string, names: string[]): number {
  const lower = text.toLowerCase()
  const needles = [...new Set(names.map((n) => n.trim().toLowerCase()).filter((n) => n.length >= 2))]
  needles.sort((a, b) => b.length - a.length) // longest first
  const taken: [number, number][] = []
  for (const needle of needles) {
    for (const start of wholeWordHits(lower, needle)) {
      const end = start + needle.length
      if (!taken.some(([a, b]) => start < b && end > a)) taken.push([start, end])
    }
  }
  return taken.length
}
