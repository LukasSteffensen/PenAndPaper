// Book page layout: page size presets, print-unit conversions and the pure page-break calculation used by the
// writing page. Display only: nothing here reads or changes the book text.
import type { PageLayout } from '../../shared/types'

export interface PagePreset {
  id: string
  label: string
  /** Everything a preset sets when chosen. The writer can still change each value afterwards. */
  layout: Omit<PageLayout, 'mode' | 'preset' | 'zoom' | 'showPageBreaks'>
}

const book = (
  widthMm: number,
  heightMm: number,
  [top, bottom, inside, outside]: [number, number, number, number],
  fontSizePt: number
): PagePreset['layout'] => ({
  widthMm,
  heightMm,
  marginTopMm: top,
  marginBottomMm: bottom,
  marginInsideMm: inside,
  marginOutsideMm: outside,
  fontSizePt,
  lineSpacing: 1.35,
  paragraphs: 'indent',
  justify: true
})

const manuscript = (widthMm: number, heightMm: number, margin: number): PagePreset['layout'] => ({
  widthMm,
  heightMm,
  marginTopMm: margin,
  marginBottomMm: margin,
  marginInsideMm: margin,
  marginOutsideMm: margin,
  fontSizePt: 12,
  lineSpacing: 2,
  paragraphs: 'indent',
  justify: false
})

/** Common printed book sizes, plus the double-spaced manuscript page agents and publishers ask for. */
export const PAGE_PRESETS: PagePreset[] = [
  { id: 'trade', label: 'Trade paperback, 6 × 9 in (152 × 229 mm)', layout: book(152.4, 228.6, [20, 22, 22, 18], 11) },
  { id: 'digest', label: 'Digest, 5.5 × 8.5 in (140 × 216 mm)', layout: book(139.7, 215.9, [18, 20, 20, 16], 11) },
  { id: 'royal', label: 'Royal, 156 × 234 mm', layout: book(156, 234, [21, 23, 23, 19], 11.5) },
  { id: 'a5', label: 'A5, 148 × 210 mm', layout: book(148, 210, [18, 20, 20, 16], 11) },
  { id: 'bformat', label: 'B-format paperback, 129 × 198 mm', layout: book(129, 198, [16, 18, 18, 14], 10.5) },
  { id: 'pocket', label: 'Pocket book, 4.25 × 6.87 in (108 × 175 mm)', layout: book(108, 174.5, [13, 15, 16, 12], 10) },
  { id: 'manuscript-a4', label: 'Manuscript, A4, double-spaced', layout: manuscript(210, 297, 25) },
  { id: 'manuscript-letter', label: 'Manuscript, US Letter, double-spaced', layout: manuscript(215.9, 279.4, 25.4) }
]

/** CSS pixels per millimetre and per point (CSS defines 96 px per inch). */
export const PX_PER_MM = 96 / 25.4
export const PX_PER_PT = 96 / 72

/** Applies a preset to a layout, keeping the mode, zoom and page-break choice. */
export function applyPreset(layout: PageLayout, presetId: string): PageLayout {
  const preset = PAGE_PRESETS.find((p) => p.id === presetId)
  return preset ? { ...layout, ...preset.layout, preset: preset.id } : { ...layout, preset: 'custom' }
}

const clamp = (n: unknown, min: number, max: number, fallback: number) =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback

/** Screen sizes in CSS pixels for a layout, with values from a hand-edited settings file kept in range. */
export function pageMetrics(layout: PageLayout) {
  const z = clamp(layout.zoom, 50, 300, 100) / 100
  const mm = (v: number, fallback: number) => clamp(v, 0, 1000, fallback) * PX_PER_MM * z
  const width = mm(layout.widthMm, 152.4)
  const height = mm(layout.heightMm, 228.6)
  const top = mm(layout.marginTopMm, 20)
  const bottom = mm(layout.marginBottomMm, 22)
  const left = mm(layout.marginInsideMm, 22)
  const right = mm(layout.marginOutsideMm, 18)
  return {
    width,
    top,
    bottom,
    left,
    right,
    /** Height of the text area of one page. */
    contentHeight: Math.max(40, height - top - bottom),
    fontSize: clamp(layout.fontSizePt, 6, 30, 11) * PX_PER_PT * z,
    lineSpacing: clamp(layout.lineSpacing, 1, 3, 1.35)
  }
}

export interface LineBox {
  top: number
  bottom: number
}

/**
 * Groups the rectangles of rendered text (as from Range.getClientRects) into lines. Rectangles that overlap
 * vertically by more than half the smaller one are on the same line. Returns lines sorted top to bottom.
 */
export function mergeLines(rects: LineBox[]): LineBox[] {
  const sorted = rects.filter((r) => r.bottom - r.top > 0.5).sort((a, b) => a.top - b.top || a.bottom - b.bottom)
  const lines: LineBox[] = []
  for (const r of sorted) {
    const last = lines[lines.length - 1]
    const overlap = last ? Math.min(last.bottom, r.bottom) - Math.max(last.top, r.top) : 0
    if (last && overlap > Math.min(last.bottom - last.top, r.bottom - r.top) / 2) {
      last.top = Math.min(last.top, r.top)
      last.bottom = Math.max(last.bottom, r.bottom)
    } else lines.push({ ...r })
  }
  return lines
}

export interface PageBreak {
  /** Where the next page's text starts (the top of its first line). */
  start: number
  /** Where to draw the cut: halfway between the last line of one page and the first line of the next. */
  mark: number
}

/**
 * Splits lines (positions relative to the top of the first page's text area) into pages of `pageHeight`.
 * A line that doesn't fit completely moves to the next page, as it would in print. A line taller than a whole
 * page stays where it is so the calculation always moves forward.
 */
export function paginate(lines: LineBox[], pageHeight: number): PageBreak[] {
  const breaks: PageBreak[] = []
  let start = 0
  let prevBottom = 0
  const tolerance = 0.5
  for (const line of lines) {
    if (line.bottom > start + pageHeight + tolerance && line.top > start + tolerance) {
      start = line.top
      breaks.push({ start, mark: Math.max(prevBottom, (prevBottom + line.top) / 2) })
    }
    prevBottom = Math.max(prevBottom, line.bottom)
  }
  return breaks
}

/** The 1-based page that a vertical position (same coordinates as `paginate`) falls on. */
export function pageAt(breaks: PageBreak[], y: number): number {
  let page = 1
  for (const b of breaks) if (y >= b.start - 0.5) page++
  return page
}
