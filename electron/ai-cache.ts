// Keeps a copy of the chapter text the AI reader last read, in <book>/ai-cache/<chapterId>.txt,
// so the app can tell how much a chapter changed since. This never touches the chapter files.
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { readChapter, writeFileAtomic } from './project-store'
import { docToText } from '../src/renderer/lib/text'
import { changedWordCount } from '../src/shared/diff'

const ID_PATTERN = /^[A-Za-z0-9_-]+$/

function cachePath(projectPath: string, chapterId: string) {
  if (!ID_PATTERN.test(chapterId)) throw new Error('Invalid chapter id')
  return path.join(projectPath, 'ai-cache', `${chapterId}.txt`)
}

export async function rememberReadText(projectPath: string, chapterId: string, text: string) {
  await fs.mkdir(path.join(projectPath, 'ai-cache'), { recursive: true })
  await writeFileAtomic(cachePath(projectPath, chapterId), text)
}

export async function changedWordsSinceRead(projectPath: string, chapterId: string): Promise<number> {
  const file = await readChapter(projectPath, chapterId)
  const now = file ? docToText(file.doc) : ''
  let before = ''
  try {
    before = await fs.readFile(cachePath(projectPath, chapterId), 'utf8')
  } catch {
    // never read by the AI
  }
  return changedWordCount(before, now)
}
