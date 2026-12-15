// Small text-matching helpers for search boxes (command palette).

/** True when every word of the query appears somewhere in the text, ignoring case and word order. */
export function matchesAllWords(query: string, text: string): boolean {
  const t = text.toLowerCase()
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => t.includes(w))
}
