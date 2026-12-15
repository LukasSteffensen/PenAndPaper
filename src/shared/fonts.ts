// Pure helpers for fonts the writer imports for the manuscript (Settings → Appearance → Import font).

export interface ImportedFont {
  /** File name inside the app's fonts folder, e.g. "Bookerly-BoldItalic.ttf". */
  file: string
  /** CSS font family, e.g. "Bookerly". Only letters, digits, spaces, '-' and '_'. */
  family: string
  weight: number
  style: 'normal' | 'italic'
}

export const FONT_EXTENSIONS = ['ttf', 'otf', 'woff', 'woff2']
/** Largest font file we accept, in bytes. Real fonts are far smaller. */
export const MAX_FONT_BYTES = 20 * 1024 * 1024

const WEIGHTS: [RegExp, number][] = [
  [/^(thin|hairline)$/, 100],
  [/^(extra|ultra)light$/, 200],
  [/^light$/, 300],
  [/^(regular|normal|book|roman)$/, 400],
  [/^medium$/, 500],
  [/^(semi|demi)bold$/, 600],
  [/^bold$/, 700],
  [/^(extra|ultra)bold$/, 800],
  [/^(black|heavy)$/, 900]
]

/**
 * Work out family, weight and style from a font file name, the way font files are usually named:
 * "Bookerly-BoldItalic.ttf", "Bookerly Bold Italic.otf", "Literata_Regular.woff2".
 */
export function parseFontFileName(file: string): ImportedFont | null {
  const m = /^(.+)\.([A-Za-z0-9]+)$/.exec(file)
  if (!m || !FONT_EXTENSIONS.includes(m[2]!.toLowerCase())) return null
  const base = m[1]!.replace(/[^A-Za-z0-9 _-]/g, '').trim()
  let style: ImportedFont['style'] = 'normal'
  let weight = 400
  // The style part is everything after the last '-' or '_', or trailing style words after a space.
  const dash = Math.max(base.lastIndexOf('-'), base.lastIndexOf('_'))
  let family = base
  let styleWords = ''
  if (dash > 0) {
    family = base.slice(0, dash)
    styleWords = base.slice(dash + 1)
  } else {
    const words = base.split(/\s+/)
    while (words.length > 1 && isStyleWord(words[words.length - 1]!)) styleWords = `${words.pop()}${styleWords}`
    family = words.join(' ')
  }
  let rest = styleWords.toLowerCase().replace(/\s+/g, '')
  if (/(italic|oblique)$/.test(rest)) {
    style = 'italic'
    rest = rest.replace(/(italic|oblique)$/, '')
  }
  if (rest) {
    const hit = WEIGHTS.find(([re]) => re.test(rest))
    if (hit) weight = hit[1]
    else family = base // not a style suffix after all, e.g. "Open-Dyslexic"
  }
  family = family.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!family) return null
  return { file, family, weight, style }
}

function isStyleWord(w: string): boolean {
  const s = w.toLowerCase()
  // "Book" and "Roman" are often part of a family name ("Old Book"), so only a dash makes them a style.
  if (s === 'book' || s === 'roman') return false
  return s === 'italic' || s === 'oblique' || WEIGHTS.some(([re]) => re.test(s))
}

/** True if the bytes start like a TrueType, OpenType, WOFF or WOFF2 font. */
export function looksLikeFont(head: Uint8Array): boolean {
  if (head.length < 4) return false
  const tag = String.fromCharCode(head[0]!, head[1]!, head[2]!, head[3]!)
  if (tag === 'OTTO' || tag === 'true' || tag === 'wOFF' || tag === 'wOF2') return true
  return head[0] === 0 && head[1] === 1 && head[2] === 0 && head[3] === 0
}

/** The CSS font stack for the manuscript: the chosen family first, then the built-in serif stack. */
export const SERIF_STACK = "'Bookerly', 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, 'Times New Roman', serif"
export const fontStack = (family: string) => `'${family.replace(/[^A-Za-z0-9 _-]/g, '')}', ${SERIF_STACK}`

/** The families among the imported fonts, sorted, each once. */
export const fontFamilies = (fonts: ImportedFont[]) => [...new Set(fonts.map((f) => f.family))].sort()
