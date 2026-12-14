// Pure helpers for character goals: merging what the AI reader found into them, and laying them out as a
// roadmap (what happened, where the character is now, what is planned). No I/O.
import { firstName, mentionChecker } from './mentions'
import type { AiGoalUpdate, ChapterMeta, Character, CharacterGoal, GoalStep, PlanBeat, PlanSection } from './types'

const norm = (s: string) => s.trim().toLowerCase()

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

/** Sort steps by their chapter's place in the book; steps without a (still existing) chapter go last. */
function byChapter(steps: GoalStep[], chapterIds: string[]): GoalStep[] {
  const pos = (s: GoalStep) => {
    const i = s.chapterId ? chapterIds.indexOf(s.chapterId) : -1
    return i === -1 ? Number.MAX_SAFE_INTEGER : i
  }
  return steps.map((s, order) => ({ s, order })).sort((a, b) => pos(a.s) - pos(b.s) || a.order - b.order).map((x) => x.s)
}

/**
 * Split a goal into the road behind the character (steps that happened, in book order) and the road ahead
 * (steps you planned). A goal that was reached or given up has no road ahead.
 */
export function goalRoadmap(goal: CharacterGoal, chapterIds: string[]): { done: GoalStep[]; planned: GoalStep[] } {
  const done = byChapter(goal.steps.filter((s) => !s.planned), chapterIds)
  const planned = goal.status === 'active' ? byChapter(goal.steps.filter((s) => s.planned), chapterIds) : []
  return { done, planned }
}

/** The chapter the story has reached: the last one with any words in it, or null before anything is written. */
export function nowChapter(chapters: ChapterMeta[]): ChapterMeta | null {
  for (let i = chapters.length - 1; i >= 0; i--) if (chapters[i].wordCount > 0) return chapters[i]
  return null
}

/** Outline beats still to be written whose title or description names the character (or an alias). */
export function upcomingBeats(character: Character, plan: PlanSection[]): { part: string; beat: PlanBeat }[] {
  const names = [character.name, ...character.aliases, firstName(character.name)].filter((n) => n.trim())
  if (!names.length) return []
  return [...plan]
    .sort((a, b) => a.order - b.order)
    .flatMap((section) =>
      section.beats
        .filter((b) => b.status === 'planned' && mentionChecker(`${b.title}\n${b.description}`)(names))
        .map((beat) => ({ part: section.title, beat }))
    )
}
