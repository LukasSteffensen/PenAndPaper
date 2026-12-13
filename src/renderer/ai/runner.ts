// Runs the AI reader: when you press the button, for the whole book, or (optionally) at the end of a session.
import { create } from 'zustand'
import type { AiRun } from '../../shared/types'
import { api } from '../api'
import { setOnCloseProject, useApp } from '../store'
import { applyAiResult, recordRun } from './apply'
import { formatUsd, priceFor } from '../../shared/pricing'

export type AiStatus =
  | { state: 'idle' }
  | { state: 'reading'; chapterId: string; chapterTitle: string; queued: number }
  | { state: 'done'; run: AiRun }
  | { state: 'error'; message: string; chapterTitle?: string }

interface AiState {
  status: AiStatus
  queue: string[]
  /** What the AI reads cost since the app was opened (Claude only). */
  sessionCostUsd: number
  setStatus(s: AiStatus): void
}

export const useAi = create<AiState>((set) => ({
  status: { state: 'idle' },
  queue: [],
  sessionCostUsd: 0,
  setStatus: (status) => set({ status })
}))

const cleanError = (err: unknown) =>
  (err as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

let running = false

/** Queue chapters to be read in order. Stops at the first error. */
export function readChapters(ids: string[]) {
  const queue = useAi.getState().queue
  const next = [...queue, ...ids.filter((id) => !queue.includes(id))]
  useAi.setState({ queue: next })
  if (!running) void drain()
}

async function drain() {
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
        useAi.getState().setStatus({ state: 'reading', chapterId, chapterTitle: chapter.title, queued: rest.length })
        await app.flushAll() // the reader reads saved files, so save first
        const { result, textHash, model, costUsd } = await api().ai.readChapter(project.path, chapterId, app.settings.ai)
        const changes = applyAiResult(chapterId, result)
        useApp.getState().updateChapter(chapterId, { aiReadHash: textHash, textHash })
        useApp.getState().updateMeta((m) => ({ ...m, aiPending: (m.aiPending ?? []).filter((id) => id !== chapterId) }))
        const run = recordRun(chapterId, model, changes, costUsd)
        if (costUsd !== undefined) useAi.setState((s) => ({ sessionCostUsd: s.sessionCostUsd + costUsd }))
        useAi.getState().setStatus({ state: 'done', run })
      } catch (err) {
        useAi.getState().setStatus({ state: 'error', message: cleanError(err), chapterTitle: chapter.title })
        useAi.setState({ queue: [] })
        break
      }
    }
  } finally {
    running = false
  }
}

// ---------- End-of-session reading (optional) ----------
//
// Every save marks the chapter as "pending" in the book file, so it survives closing the app. When a session
// ends (you stop writing for SESSION_IDLE_MS), and when you next open the book after closing it, pending
// chapters that changed by at least `minChangedWords` since their last AI read are read. Chapters with
// smaller changes stay pending, so edits add up over several sessions.

/** How long without saving before the writing session counts as over. */
export const SESSION_IDLE_MS = 10 * 60_000
let idleTimer: ReturnType<typeof setTimeout> | undefined

/** Called by the editor after each save. */
export function noteChapterSaved(chapterId: string, textHash: string) {
  const app = useApp.getState()
  const chapter = app.project?.meta.chapters.find((c) => c.id === chapterId)
  if (!chapter) return
  const pending = app.project!.meta.aiPending ?? []
  const changed = chapter.aiReadHash !== textHash
  if (changed && !pending.includes(chapterId)) app.updateMeta((m) => ({ ...m, aiPending: [...(m.aiPending ?? []), chapterId] }))
  if (!changed && pending.includes(chapterId)) app.updateMeta((m) => ({ ...m, aiPending: (m.aiPending ?? []).filter((id) => id !== chapterId) }))
  clearTimeout(idleTimer)
  if (app.settings.ai.provider !== 'off' && app.settings.ai.autoMode === 'session') {
    idleTimer = setTimeout(() => void endSession(), SESSION_IDLE_MS)
  }
}

/** Read the pending chapters that changed enough. Safe to call any time. */
export async function endSession() {
  clearTimeout(idleTimer)
  const app = useApp.getState()
  const project = app.project
  if (!project || app.settings.ai.provider === 'off' || app.settings.ai.autoMode !== 'session') return
  const pending = project.meta.aiPending ?? []
  if (!pending.length) return
  await app.flushAll()
  const min = Math.max(0, app.settings.ai.minChangedWords)
  const toRead: string[] = []
  for (const id of pending) {
    if (!project.meta.chapters.some((c) => c.id === id)) continue
    try {
      if ((await api().ai.changedWords(project.path, id)) >= min) toRead.push(id)
    } catch {
      // chapter missing or unreadable: skip
    }
  }
  // Keep chapters in book order.
  const order = new Map(project.meta.chapters.map((c, i) => [c.id, i]))
  toRead.sort((a, b) => order.get(a)! - order.get(b)!)
  if (toRead.length) readChapters(toRead)
}

/** Chapters whose saved text differs from what the AI last read (or that it never read). */
export function chaptersNeedingRead(): string[] {
  const meta = useApp.getState().project?.meta
  if (!meta) return []
  return meta.chapters
    .filter((c) => c.wordCount > 0 && (!c.aiReadHash || (c.textHash !== undefined && c.textHash !== c.aiReadHash)))
    .map((c) => c.id)
}

export type ChapterAiState = 'off' | 'never' | 'changed' | 'current'

export function chapterAiState(c: { aiReadHash?: string; textHash?: string }, providerOn: boolean): ChapterAiState {
  if (!providerOn) return 'off'
  if (!c.aiReadHash) return 'never'
  return c.textHash !== undefined && c.textHash !== c.aiReadHash ? 'changed' : 'current'
}

// ---------- Cost estimate ----------

/** Very rough cost estimate in USD for reading the given chapters with Claude. */
export function estimateCost(chapterIds: string[]): { requests: number; usd: number | null } {
  const { settings, project } = useApp.getState()
  if (settings.ai.provider !== 'claude' || !project) return { requests: chapterIds.length, usd: null }
  const [inPrice, outPrice] = priceFor(settings.ai.claudeModel)
  let usd = 0
  for (const id of chapterIds) {
    const words = project.meta.chapters.find((c) => c.id === id)?.wordCount ?? 0
    const input = words * 1.4 + 8000 // chapter + notes, summaries and instructions
    const output = 4000 // notes and reasoning
    usd += (input * inPrice + output * outPrice) / 1_000_000
  }
  return { requests: chapterIds.length, usd }
}

/** "about $0.03" for the given chapters, or null when the reader runs locally (no cost) or is off. */
export function estimateLabel(chapterIds: string[]): string | null {
  const { usd } = estimateCost(chapterIds)
  if (usd === null) return null
  return usd < 0.01 ? 'under $0.01' : `about ${formatUsd(usd)}`
}

export function cancelAutoReads() {
  clearTimeout(idleTimer)
  useAi.setState({ queue: [], status: { state: 'idle' } })
}

setOnCloseProject(cancelAutoReads)
