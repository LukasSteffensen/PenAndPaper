// Reads and writes project folders on disk. Everything stays local.
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { ChapterFile, EntityKind, OpenedProject, ProjectMeta } from '../src/shared/types'

export const PROJECT_FILE = 'pen-and-paper.json'
const CHAPTER_DIR = 'chapters'
const RESERVED_DIRS = ['characters', 'plan', 'lore', 'places', 'maps']
const ID_PATTERN = /^[A-Za-z0-9_-]+$/

/** Write a file atomically: write to a temp file, then rename over the target. */
export async function writeFileAtomic(file: string, data: string): Promise<void> {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  await fs.writeFile(tmp, data, 'utf8')
  try {
    await fs.rename(tmp, file)
  } catch (err) {
    await fs.rm(tmp, { force: true })
    throw err
  }
}

function chapterPath(projectPath: string, id: string): string {
  if (!ID_PATTERN.test(id)) throw new Error(`Invalid chapter id: ${id}`)
  return path.join(projectPath, CHAPTER_DIR, `${id}.json`)
}

export function sanitizeFolderName(title: string): string {
  const cleaned = title
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/[. ]+$/g, '')
    .trim()
  return cleaned.slice(0, 80) || 'Untitled book'
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p)
    return true
  } catch {
    return false
  }
}

export function newProjectMeta(title: string, author: string): ProjectMeta {
  const now = new Date().toISOString()
  return {
    formatVersion: 1,
    id: randomUUID(),
    title: title.trim() || 'Untitled book',
    author: author.trim(),
    language: 'en-US',
    wordTarget: 80000,
    chapters: [
      {
        id: randomUUID(),
        title: 'Chapter 1',
        summary: '',
        notes: '',
        status: 'draft',
        wordCount: 0,
        createdAt: now,
        updatedAt: now
      }
    ],
    customWords: [],
    createdAt: now,
    updatedAt: now
  }
}

/** Create a new project folder inside parentDir. Returns the opened project. */
export async function createProject(parentDir: string, title: string, author: string): Promise<OpenedProject> {
  const base = sanitizeFolderName(title)
  let dir = path.join(parentDir, base)
  for (let n = 2; await exists(dir); n++) dir = path.join(parentDir, `${base} (${n})`)

  await fs.mkdir(path.join(dir, CHAPTER_DIR), { recursive: true })
  for (const d of RESERVED_DIRS) await fs.mkdir(path.join(dir, d), { recursive: true })

  const meta = newProjectMeta(title, author)
  await saveMeta(dir, meta)
  const first = meta.chapters[0]
  await writeChapter(dir, { id: first.id, doc: { type: 'doc', content: [{ type: 'paragraph' }] } })
  return { path: dir, meta }
}

/** Fill in fields that might be missing in older or hand-edited project files. */
export function normalizeMeta(raw: Partial<ProjectMeta>): ProjectMeta {
  const now = new Date().toISOString()
  return {
    formatVersion: 1,
    id: raw.id ?? randomUUID(),
    title: raw.title ?? 'Untitled book',
    author: raw.author ?? '',
    language: raw.language ?? 'en-US',
    wordTarget: typeof raw.wordTarget === 'number' ? raw.wordTarget : 80000,
    chapters: (raw.chapters ?? []).map((c) => ({
      id: c.id,
      title: c.title ?? 'Untitled chapter',
      // Older files used `synopsis` for the summary.
      summary: c.summary ?? (c as { synopsis?: string }).synopsis ?? '',
      summarySource: c.summarySource,
      textHash: c.textHash,
      aiReadHash: c.aiReadHash,
      notes: c.notes ?? '',
      status: c.status ?? 'draft',
      wordCount: c.wordCount ?? 0,
      createdAt: c.createdAt ?? now,
      updatedAt: c.updatedAt ?? now
    })),
    customWords: raw.customWords ?? [],
    aiPending: raw.aiPending ?? [],
    createdAt: raw.createdAt ?? now,
    updatedAt: raw.updatedAt ?? now
  }
}

/** Open a project. Accepts the project folder or the pen-and-paper.json file inside it. */
export async function openProject(target: string): Promise<OpenedProject> {
  const dir = path.basename(target) === PROJECT_FILE ? path.dirname(target) : target
  const raw = await fs.readFile(path.join(dir, PROJECT_FILE), 'utf8')
  const meta = normalizeMeta(JSON.parse(raw))
  await fs.mkdir(path.join(dir, CHAPTER_DIR), { recursive: true })
  return { path: dir, meta }
}

export async function saveMeta(projectPath: string, meta: ProjectMeta): Promise<void> {
  await writeFileAtomic(path.join(projectPath, PROJECT_FILE), JSON.stringify(meta, null, 2) + '\n')
}

export async function readChapter(projectPath: string, id: string): Promise<ChapterFile | null> {
  try {
    const raw = await fs.readFile(chapterPath(projectPath, id), 'utf8')
    return JSON.parse(raw) as ChapterFile
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw err
  }
}

export async function writeChapter(projectPath: string, file: ChapterFile): Promise<void> {
  await fs.mkdir(path.join(projectPath, CHAPTER_DIR), { recursive: true })
  await writeFileAtomic(chapterPath(projectPath, file.id), JSON.stringify(file, null, 2) + '\n')
}

/** Deleted chapters are moved to chapters/.trash instead of being removed outright. */
export async function removeChapter(projectPath: string, id: string): Promise<void> {
  const src = chapterPath(projectPath, id)
  if (!(await exists(src))) return
  const trash = path.join(projectPath, CHAPTER_DIR, '.trash')
  await fs.mkdir(trash, { recursive: true })
  await fs.rename(src, path.join(trash, `${id}.${Date.now()}.json`))
}

// ---------- Entities: one JSON file per item in <project>/<kind>/ ----------

const ENTITY_KINDS: EntityKind[] = ['characters', 'plan', 'lore', 'places', 'ai-history']

function entityDir(projectPath: string, kind: EntityKind): string {
  if (!ENTITY_KINDS.includes(kind)) throw new Error(`Unknown entity kind: ${kind}`)
  return path.join(projectPath, kind)
}

function entityPath(projectPath: string, kind: EntityKind, id: string): string {
  if (!ID_PATTERN.test(id)) throw new Error(`Invalid id: ${id}`)
  return path.join(entityDir(projectPath, kind), `${id}.json`)
}

export async function listEntities(projectPath: string, kind: EntityKind): Promise<unknown[]> {
  const dir = entityDir(projectPath, kind)
  let files: string[]
  try {
    files = await fs.readdir(dir)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw err
  }
  const out: unknown[] = []
  for (const f of files) {
    if (!f.endsWith('.json')) continue
    try {
      out.push(JSON.parse(await fs.readFile(path.join(dir, f), 'utf8')))
    } catch (err) {
      console.error(`Skipping unreadable ${kind} file ${f}:`, err)
    }
  }
  return out
}

export async function writeEntity(projectPath: string, kind: EntityKind, entity: { id: string }): Promise<void> {
  await fs.mkdir(entityDir(projectPath, kind), { recursive: true })
  await writeFileAtomic(entityPath(projectPath, kind, entity.id), JSON.stringify(entity, null, 2) + '\n')
}

/** Deleted items are moved to <kind>/.trash. */
export async function removeEntity(projectPath: string, kind: EntityKind, id: string): Promise<void> {
  const src = entityPath(projectPath, kind, id)
  if (!(await exists(src))) return
  const trash = path.join(entityDir(projectPath, kind), '.trash')
  await fs.mkdir(trash, { recursive: true })
  await fs.rename(src, path.join(trash, `${id}.${Date.now()}.json`))
}

// ---------- World map image: <project>/maps/world.<ext> ----------

const MAP_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif'
}
export const MAP_EXTENSIONS = Object.keys(MAP_TYPES).map((e) => e.slice(1))

async function findMap(projectPath: string): Promise<string | null> {
  const dir = path.join(projectPath, 'maps')
  try {
    const f = (await fs.readdir(dir)).find((n) => /^world\./.test(n) && MAP_TYPES[path.extname(n).toLowerCase()])
    return f ? path.join(dir, f) : null
  } catch {
    return null
  }
}

export async function loadMapImage(projectPath: string): Promise<string | null> {
  const file = await findMap(projectPath)
  if (!file) return null
  const data = await fs.readFile(file)
  return `data:${MAP_TYPES[path.extname(file).toLowerCase()]};base64,${data.toString('base64')}`
}

export async function setMapImage(projectPath: string, source: string): Promise<string | null> {
  const ext = path.extname(source).toLowerCase()
  if (!MAP_TYPES[ext]) throw new Error('Please choose a PNG, JPG, WebP or GIF image.')
  const dir = path.join(projectPath, 'maps')
  await fs.mkdir(dir, { recursive: true })
  const old = await findMap(projectPath)
  if (old) await fs.rename(old, path.join(dir, `previous-${Date.now()}${path.extname(old)}`))
  await fs.copyFile(source, path.join(dir, `world${ext}`))
  return loadMapImage(projectPath)
}
