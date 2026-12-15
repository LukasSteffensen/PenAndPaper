// Tests for reading family, weight and style from imported font file names.
import { describe, expect, it } from 'vitest'
import { fontFamilies, fontStack, looksLikeFont, parseFontFileName } from '../src/shared/fonts'

describe('parseFontFileName', () => {
  it('reads the usual dash-separated names', () => {
    expect(parseFontFileName('Bookerly-Regular.ttf')).toEqual({
      file: 'Bookerly-Regular.ttf',
      family: 'Bookerly',
      weight: 400,
      style: 'normal'
    })
    expect(parseFontFileName('Bookerly-BoldItalic.ttf')).toMatchObject({ family: 'Bookerly', weight: 700, style: 'italic' })
    expect(parseFontFileName('Bookerly-Italic.otf')).toMatchObject({ weight: 400, style: 'italic' })
    expect(parseFontFileName('Literata_SemiBold.woff2')).toMatchObject({ family: 'Literata', weight: 600 })
  })
  it('reads space-separated names', () => {
    expect(parseFontFileName('Bookerly Bold Italic.ttf')).toMatchObject({ family: 'Bookerly', weight: 700, style: 'italic' })
    expect(parseFontFileName('Old Book.ttf')).toMatchObject({ family: 'Old Book', weight: 400, style: 'normal' })
  })
  it('keeps a dash that is part of the name', () => {
    expect(parseFontFileName('Open-Dyslexic.otf')).toMatchObject({ family: 'Open-Dyslexic', weight: 400 })
  })
  it('rejects other files and strips unsafe characters', () => {
    expect(parseFontFileName('notes.txt')).toBeNull()
    expect(parseFontFileName("Evil');}.ttf")?.family).toBe('Evil')
  })
})

describe('font helpers', () => {
  it('recognises font file headers', () => {
    expect(looksLikeFont(new Uint8Array([0, 1, 0, 0, 9]))).toBe(true)
    expect(looksLikeFont(new TextEncoder().encode('wOF2xxxx'))).toBe(true)
    expect(looksLikeFont(new TextEncoder().encode('<html>'))).toBe(false)
  })
  it('puts Bookerly first in the default serif stack and the chosen family before it', () => {
    expect(fontStack('Literata')).toMatch(/^'Literata', 'Bookerly', /)
    expect(fontFamilies([
      { file: 'b.ttf', family: 'B', weight: 400, style: 'normal' },
      { file: 'a.ttf', family: 'A', weight: 400, style: 'normal' },
      { file: 'a2.ttf', family: 'A', weight: 700, style: 'normal' }
    ])).toEqual(['A', 'B'])
  })
})
