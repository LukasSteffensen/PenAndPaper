// Re-ranks Hunspell suggestions so the most likely fix comes first
// (nspell returns them roughly alphabetically).

/** Optimal string alignment distance (Levenshtein + adjacent transpositions). */
export function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[a.length][b.length]
}

const sorted = (s: string) => [...s].sort().join('')

/** True if `short` can be made from `long` by deleting characters (a dropped-letter typo). */
const isSubsequence = (short: string, long: string) => {
  let i = 0
  for (const ch of long) if (ch === short[i]) i++
  return i === short.length
}

export function rankSuggestions(word: string, suggestions: string[]): string[] {
  const w = word.toLowerCase()
  const isLower = word === w
  const score = (s: string) => {
    const l = s.toLowerCase()
    let v = editDistance(w, l) * 10
    if (sorted(l) === sorted(w)) v -= 3
    if (l[0] === w[0]) v -= 2
    if (l.length === w.length) v -= 1
    if (l.length === w.length + 1 && isSubsequence(w, l)) v -= 2
    if (isLower && s !== l) v += 3
    return v
  }
  return suggestions
    .map((s, i) => ({ s, i, v: score(s) }))
    .sort((a, b) => a.v - b.v || a.i - b.i)
    .map((x) => x.s)
}
