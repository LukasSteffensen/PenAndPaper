// Fonts the writer imports for the manuscript (e.g. their own copy of Bookerly). They are copied into
// <userData>/fonts so they work offline and on every book; removing one moves it to fonts/.trash.
import { app } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { MAX_FONT_BYTES, looksLikeFont, parseFontFileName, type ImportedFont } from '../src/shared/fonts'

const fontsDir = () => path.join(app.getPath('userData'), 'fonts')

export async function listFonts(): Promise<ImportedFont[]> {
  let names: string[] = []
  try {
    names = await fs.readdir(fontsDir())
  } catch {
    return [] // no fonts imported yet
  }
  return names
    .map((n) => parseFontFileName(n))
    .filter((f): f is ImportedFont => !!f && f.file === path.basename(f.file))
    .sort((a, b) => a.family.localeCompare(b.family) || a.weight - b.weight || a.style.localeCompare(b.style))
}

/** Copy font files into the fonts folder. Throws a sentence the writer can act on if a file isn't a font. */
export async function importFonts(sources: string[]): Promise<ImportedFont[]> {
  await fs.mkdir(fontsDir(), { recursive: true })
  for (const src of sources) {
    const name = path.basename(src)
    const parsed = parseFontFileName(name)
    if (!parsed) throw new Error(`“${name}” is not a font file. Choose .ttf, .otf, .woff or .woff2 files.`)
    const data = await fs.readFile(src)
    if (data.length > MAX_FONT_BYTES || !looksLikeFont(data.subarray(0, 4)))
      throw new Error(`“${name}” doesn't look like a font file, so it wasn't imported.`)
    // Keep only safe characters in the stored name so it can be read back by name later.
    const safe = name.replace(/[^A-Za-z0-9 ._-]/g, '')
    const tmp = path.join(fontsDir(), `${safe}.${process.pid}.${Date.now()}.tmp`)
    await fs.writeFile(tmp, data)
    await fs.rename(tmp, path.join(fontsDir(), safe))
  }
  return listFonts()
}

async function fontPath(file: string): Promise<string> {
  const known = await listFonts()
  if (!known.some((f) => f.file === file)) throw new Error('That font is no longer in the fonts folder.')
  return path.join(fontsDir(), file)
}

export async function readFont(file: string): Promise<Uint8Array> {
  return new Uint8Array(await fs.readFile(await fontPath(file)))
}

export async function removeFont(file: string): Promise<ImportedFont[]> {
  const from = await fontPath(file)
  const trash = path.join(fontsDir(), '.trash')
  await fs.mkdir(trash, { recursive: true })
  await fs.rename(from, path.join(trash, `${Date.now()}-${file}`))
  return listFonts()
}
