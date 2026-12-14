// Unit tests for the book page layout: presets, print-unit sizes and where page breaks fall.
import { describe, expect, it } from 'vitest'
import {
  applyPreset,
  mergeLines,
  pageAt,
  pageMetrics,
  paginate,
  PAGE_PRESETS,
  type LineBox
} from '../src/renderer/lib/pages'
import { DEFAULT_SETTINGS } from '../src/shared/types'

/** `n` lines of height 15 on a 20 px line pitch, starting at `from`. */
const lines = (n: number, from = 0): LineBox[] =>
  Array.from({ length: n }, (_, i) => ({ top: from + i * 20 + 2, bottom: from + i * 20 + 17 }))

describe('page metrics', () => {
  it('turns millimetres and points into CSS pixels at 100% zoom', () => {
    const m = pageMetrics({ ...DEFAULT_SETTINGS.page, zoom: 100 })
    expect(m.width).toBeCloseTo(576, 0) // 6 in × 96 px
    expect(m.fontSize).toBeCloseTo(14.67, 1) // 11 pt
    expect(m.contentHeight).toBeCloseTo(864 - (42 * 96) / 25.4, 0)
  })
  it('scales everything together with the zoom, so a page holds the same text', () => {
    const a = pageMetrics({ ...DEFAULT_SETTINGS.page, zoom: 100 })
    const b = pageMetrics({ ...DEFAULT_SETTINGS.page, zoom: 200 })
    expect(b.width / a.width).toBeCloseTo(2)
    expect(b.fontSize / a.fontSize).toBeCloseTo(2)
    expect(b.contentHeight / a.contentHeight).toBeCloseTo(2)
  })
  it('keeps hand-edited nonsense in range', () => {
    const m = pageMetrics({ ...DEFAULT_SETTINGS.page, fontSizePt: Number.NaN, zoom: 9999, heightMm: -5 })
    expect(m.fontSize).toBeCloseTo(11 * (96 / 72) * 3)
    expect(m.contentHeight).toBeGreaterThanOrEqual(40)
  })
})

describe('presets', () => {
  it('the default layout matches the trade paperback preset', () => {
    const trade = PAGE_PRESETS.find((p) => p.id === DEFAULT_SETTINGS.page.preset)!
    expect(DEFAULT_SETTINGS.page).toMatchObject(trade.layout)
  })
  it('applying a preset keeps the mode, zoom and page-break choice', () => {
    const before = { ...DEFAULT_SETTINGS.page, zoom: 90, showPageBreaks: false }
    const after = applyPreset(before, 'manuscript-a4')
    expect(after).toMatchObject({
      preset: 'manuscript-a4',
      widthMm: 210,
      lineSpacing: 2,
      zoom: 90,
      showPageBreaks: false
    })
    expect(applyPreset(before, 'nope').preset).toBe('custom')
  })
})

describe('page breaks', () => {
  it('merges the pieces of one line and keeps lines apart', () => {
    const merged = mergeLines([
      { top: 22, bottom: 37 },
      { top: 2, bottom: 17 },
      { top: 3, bottom: 16 },
      { top: 0, bottom: 0 }
    ])
    expect(merged).toEqual([
      { top: 2, bottom: 17 },
      { top: 22, bottom: 37 }
    ])
  })
  it('starts a new page with the first line that does not fit', () => {
    // 10 lines fit in 200 px (the 10th ends at 197); the 11th starts page 2.
    const breaks = paginate(lines(25), 200)
    expect(breaks.map((b) => b.start)).toEqual([202, 402])
    // The cut is drawn in the gap between the two lines.
    expect(breaks[0].mark).toBeGreaterThan(197)
    expect(breaks[0].mark).toBeLessThan(202)
  })
  it('measures each page from where it really starts', () => {
    // A line that only just misses page 1 begins page 2, and page 2 counts from its top.
    const breaks = paginate(
      [
        { top: 0, bottom: 150 },
        { top: 160, bottom: 210 },
        { top: 215, bottom: 350 }
      ],
      200
    )
    expect(breaks.map((b) => b.start)).toEqual([160])
  })
  it('never loops on a line taller than a page', () => {
    const breaks = paginate(
      [
        { top: 0, bottom: 500 },
        { top: 510, bottom: 520 }
      ],
      200
    )
    expect(breaks.map((b) => b.start)).toEqual([510])
  })
  it('has no breaks for a short chapter', () => {
    expect(paginate(lines(3), 200)).toEqual([])
    expect(paginate([], 200)).toEqual([])
  })
  it('finds the page a position is on', () => {
    const breaks = paginate(lines(25), 200)
    expect(pageAt(breaks, 10)).toBe(1)
    expect(pageAt(breaks, 202)).toBe(2)
    expect(pageAt(breaks, 450)).toBe(3)
  })
})
