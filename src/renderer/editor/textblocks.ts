import type { Node as PMNode } from '@tiptap/pm/model'

export interface TextBlock {
  /** Document position of the first character of `text`. */
  start: number
  /** Text of the block. Inline leaf nodes (e.g. hard breaks) become one character each, so text index i is at position start + i. */
  text: string
}

export function collectTextBlocks(doc: PMNode, leafChar = '\n'): TextBlock[] {
  const blocks: TextBlock[] = []
  doc.descendants((node, pos) => {
    if (node.isTextblock) {
      blocks.push({ start: pos + 1, text: node.textBetween(0, node.content.size, undefined, leafChar) })
      return false
    }
    return true
  })
  return blocks
}

export interface WordAt {
  word: string
  from: number
  to: number
}

// Letters with apostrophes or hyphens inside ("don't", "well-known"). Words containing digits are skipped.
const WORD_RE = /[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu

export function normalizeWord(word: string): string {
  return word.replace(/’/g, "'")
}

export function collectWords(doc: PMNode): WordAt[] {
  const out: WordAt[] = []
  for (const block of collectTextBlocks(doc, '￼')) {
    for (const m of block.text.matchAll(WORD_RE)) {
      const raw = m[0]
      const idx = m.index ?? 0
      const before = block.text[idx - 1]
      const after = block.text[idx + raw.length]
      // Skip parts of tokens like "abc123", e-mail addresses and URLs.
      if (before && /[\p{N}_@/\\]/u.test(before)) continue
      if (after && /[\p{N}_@]/u.test(after)) continue
      if (raw.length < 2) continue
      out.push({ word: normalizeWord(raw), from: block.start + idx, to: block.start + idx + raw.length })
    }
  }
  return out
}
