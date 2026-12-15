// Tests for the command palette's text matching.
import { describe, expect, it } from 'vitest'
import { matchesAllWords } from '../src/renderer/lib/search'

describe('matchesAllWords', () => {
  it('matches every word in any order, ignoring case', () => {
    expect(matchesAllWords('keep ashen', 'The Ashen Keep')).toBe(true)
    expect(matchesAllWords('MIRA', 'Mira Dragn · Protagonist')).toBe(true)
  })
  it('needs all words to match', () => {
    expect(matchesAllWords('mira castle', 'Mira Dragn')).toBe(false)
  })
  it('matches everything for an empty or blank query', () => {
    expect(matchesAllWords('', 'anything')).toBe(true)
    expect(matchesAllWords('   ', 'anything')).toBe(true)
  })
})
