// Runs the AI reader: on request, for the whole book, or automatically after you pause writing.
import { create } from 'zustand'
import type { AiRun } from '../../shared/types'
import { hashText } from '../../shared/hash'
import { api } from '../api'
import { setOnCloseProject, useApp } from '../store'
import { applyAiResult, recordRun } from './apply'

/** How long you need to stop typing before a changed chapter is read automatically. */
export const AUTO_READ_DELAY_MS = 90_000
/** Chapters shorter than this aren't read automatically. */
const AUTO_MIN_WORDS = 80

export type AiStatus =
  | { state: 'idle' }
  | { state: 'reading'; chapterTitle: string; queued: number }
  | { state: 'done'; run: AiRun }
  | { state: 'error'; message: string; chapterTitle?: string }

interface AiState {
  status: AiStatus
  queue: string[]
  setStatus(s: AiStatus): void
}

export const useAi = create<AiState>((set) => ({
  status: { state: 'idle' },
  queue: [],
  setStatus: (status) => set({ status })
}))

const cleanError = (err: unknown) =>
  (err as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

let running = false

/** Queue chapters to be read in order. `force` reads them even if unchanged since the last read. */
export function readChapters(ids: string[], force = true) {
  const queue = useAi.getState().queue
  const next = [...queue, ...ids.filter((id) => !queue.includes(id))]
  useAi.setState({ queue: next })
  if (!running) void drain(force)
}

async function drain(force: boolean) {
  running = true
  try {
    while (useAi.getState().queue.length) {
      const [chapterId, ...rest] = useAi.getState().queue
      useAi.setState({ queue: rest })
      const app = useApp.getState()
      const project = app.project
      const chapter = project?.meta.chapters.find((c) => c.id === chapterId)
      if (!project || !chapter) continue
      if (app.settings.ai.provider === 'off') {
        useAi.getState().setStatus({ state: 'error', message: 'Turn on the AI reader in Settings first.' })
        useAi.setState({ queue: [] })
        break
      }
      try {
        useAi.getState().setStatus({ state: 'reading', chapterTitle: chapter.title, queued: rest.length })
        await app.flushAll() // the reader reads saved files, so save first
        const { result, textHash, model } = await api().ai.readChapter(project.path, chapterId, app.settings.ai)
        const changes = applyAiResult(chapterId, result)
        useApp.getState().updateChapter(chapterId, { aiReadHash: textHash })
        const run = recordRun(chapterId, model, changes)
        useAi.getState().setStatus({ state: 'done', run })
      } catch (err) {
        useAi.getState().setStatus({ state: 'error', message: cleanError(err), chapterTitle: chapter.title })
        if (!force) break
      }
    }
  } finally {
    running = false
  }
}

// ---------- Automatic reading after a pause ----------

const autoTimers = new Map<string, ReturnType<typeof setTimeout>>()

/** Called by the editor after each save. Reads the chapter once you've paused writing for a while. */
export function noteChapterSaved(chapterId: string, text: string, words: number) {
  const { settings, project } = useApp.getState()
  clearTimeout(autoTimers.get(chapterId))
  if (settings.ai.provider === 'off' || !settings.ai.auto || words < AUTO_MIN_WORDS) return
  const hash = hashText(text)
  const chapter = project?.meta.chapters.find((c) => c.id === chapterId)
  if (!chapter || chapter.aiReadHash === hash) return
  autoTimers.set(
    chapterId,
    setTimeout(() => {
      autoTimers.delete(chapterId)
      readChapters([chapterId], false)
    }, AUTO_READ_DELAY_MS)
  )
}

export function cancelAutoReads() {
  for (const t of autoTimers.values()) clearTimeout(t)
  autoTimers.clear()
  useAi.setState({ queue: [], status: { state: 'idle' } })
}

setOnCloseProject(cancelAutoReads)
