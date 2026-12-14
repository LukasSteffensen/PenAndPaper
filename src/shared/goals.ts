// Pure helpers for character goals: merging what the AI reader found into them, and laying their steps out
// along the chapters for the progress track. No I/O.
import type { AiGoalUpdate, CharacterGoal, GoalStep, GoalStepKind } from './types'

const norm = (s: string) => s.trim().toLowerCase()

/** How much one step moves the character toward the goal on the progress track. */
export const STEP_WEIGHT: Record<GoalStepKind, number> = { progress: 1, setback: -1, turn: 0 }

/**
 * Merge the AI reader's goal updates from one chapter into a character's goals. Returns the same array when
 * nothing changes, so callers can skip saving.
 *
 * - Goals are matched by id, then by title. Unknown goals are created.
 * - Steps you added are never touched. A re-read of a chapter replaces only the AI's own steps from it.
 * - The status is changed only when you haven't set it yourself and no step comes from a later chapter,
 *   so re-reading chapter 3 can't reopen a goal reached in chapter 9.
 */
export function mergeGoalUpdates(
  goals: CharacterGoal[],
  updates: AiGoalUpdate[],
  chapterId: string,
  chapterIndex: (id: string) => number,
  makeId: () => string
): CharacterGoal[] {
  const thisIndex = chapterIndex(chapterId)
  let changed = false
  const next = goals.map((g) => ({ ...g }))

  for (const u of updates) {
    if (!u.title.trim() && !u.id) continue
    let goal = (u.id ? next.find((g) => g.id === u.id) : undefined) ?? next.find((g) => norm(g.title) === norm(u.title))
    if (!goal) {
      if (!u.title.trim()) continue
      goal = { id: makeId(), title: u.title.trim(), status: u.status ?? 'active', statusBy: 'ai', notes: '', steps: [] }
      next.push(goal)
      changed = true
    }

    const g = goal
    if (u.step && u.step.text.trim()) {
      const text = u.step.text.trim()
      const kept = g.steps.filter((s) => !(s.by === 'ai' && s.chapterId === chapterId))
      const duplicate = kept.some((s) => s.chapterId === chapterId && norm(s.text) === norm(text))
      const steps = duplicate ? kept : [...kept, { id: makeId(), text, kind: u.step.kind, chapterId, by: 'ai' as const }]
      if (JSON.stringify(steps.map(stepKey)) !== JSON.stringify(g.steps.map(stepKey))) {
        // Keep the id of an identical AI step from an earlier read of this chapter, so nothing flickers.
        g.steps = steps.map((s) => g.steps.find((old) => stepKey(old) === stepKey(s)) ?? s)
        changed = true
      }
    }

    const laterStep = g.steps.some((s) => s.chapterId && s.chapterId !== chapterId && chapterIndex(s.chapterId) > thisIndex)
    if (u.status && u.status !== g.status && g.statusBy !== 'user' && !laterStep) {
      g.status = u.status
      g.statusBy = 'ai'
      changed = true
    }
  }
  return changed ? next : goals
}

const stepKey = (s: GoalStep) => `${s.by}|${s.chapterId}|${s.kind}|${s.text}`

export interface TrackPoint {
  step: GoalStep
  /** Position of the step's chapter in the book, from 0. */
  chapterIndex: number
  /** Running total of STEP_WEIGHT up to and including this step. */
  level: number
}

/**
 * Lay a goal's steps out in book order with a running level (+1 for progress, -1 for a setback, 0 for a turn).
 * Steps without a chapter, or whose chapter was deleted, are returned separately and not drawn.
 */
export function goalTrack(goal: CharacterGoal, chapterIds: string[]): { points: TrackPoint[]; unplaced: GoalStep[] } {
  const placed = goal.steps
    .map((step, order) => ({ step, order, chapterIndex: step.chapterId ? chapterIds.indexOf(step.chapterId) : -1 }))
    .filter((x) => x.chapterIndex >= 0)
    .sort((a, b) => a.chapterIndex - b.chapterIndex || a.order - b.order)
  let level = 0
  const points = placed.map(({ step, chapterIndex }) => {
    level += STEP_WEIGHT[step.kind]
    return { step, chapterIndex, level }
  })
  const unplaced = goal.steps.filter((s) => !s.chapterId || !chapterIds.includes(s.chapterId))
  return { points, unplaced }
}

/** Steps in the order they happen in the book, with steps outside any chapter at the end. */
export function stepsInBookOrder(goal: CharacterGoal, chapterIds: string[]): GoalStep[] {
  const { points, unplaced } = goalTrack(goal, chapterIds)
  return [...points.map((p) => p.step), ...unplaced]
}
