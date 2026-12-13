import { describe, expect, it } from 'vitest'
import { bookToHtml, bookToMarkdown, countDocWords, countWords, docToText } from '../src/renderer/lib/text'
import type { DocJSON } from '../src/shared/types'

const doc: DocJSON = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'The Start' }] },
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'It was a ' },
        { type: 'text', text: 'dark', marks: [{ type: 'italic' }] },
        { type: 'text', text: ' and stormy night. Don’t panic — well-known <tricks>.' }
      ]
    },
    { type: 'horizontalRule' },
    { type: 'paragraph', content: [{ type: 'text', text: 'Æble på øen, Straße.' }] }
  ]
}

describe('word counting', () => {
  it('counts words with apostrophes, hyphens and accents as single words', () => {
    expect(countWords('Don’t panic, well-known æble Straße 42')).toBe(6)
    expect(countWords('  ')).toBe(0)
    expect(countWords('— … ---')).toBe(0)
  })
  it('counts a document', () => {
    expect(countDocWords(doc)).toBe(2 + 11 + 4)
  })
  it('separates blocks in plain text', () => {
    expect(docToText(doc).split('\n\n')).toHaveLength(4)
  })
})

describe('export', () => {
  const book = { title: 'My Book', author: 'Me', chapters: [{ title: 'One', doc }] }
  it('renders markdown with marks, scene breaks and escaping', () => {
    const md = bookToMarkdown(book)
    expect(md).toContain('# My Book')
    expect(md).toContain('## One')
    expect(md).toContain('*dark*')
    expect(md).toContain('* * *')
    expect(md).toContain('\\<tricks\\>')
  })
  it('renders escaped html', () => {
    const html = bookToHtml(book)
    expect(html).toContain('<em>dark</em>')
    expect(html).toContain('&lt;tricks&gt;')
    expect(html).toContain('<hr />')
  })
})

import { editDistance, rankSuggestions } from '../src/renderer/editor/rank'

describe('suggestion ranking', () => {
  it('treats transpositions as one edit', () => {
    expect(editDistance('teh', 'the')).toBe(1)
    expect(editDistance('kitten', 'sitting')).toBe(3)
  })
  it('puts the likely fix first', () => {
    expect(rankSuggestions('tiem', ['chem', 'item', 'teem', 'them', 'tie', 'time', 'Diem', 'Tim'])[0]).toBe('time')
    expect(rankSuggestions('teh', ['ten', 'eh', 'tea', 'the', 'Te'])[0]).toBe('the')
    expect(rankSuggestions('dragn', ['drag', 'dragon', 'drags', 'drain', 'drawn'])[0]).toBe('dragon')
  })
})
