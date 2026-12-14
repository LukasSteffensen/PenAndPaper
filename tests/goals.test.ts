// Character goals: merging the AI reader's goal updates and laying steps out along the chapters.
import { describe, expect, it } from 'vitest'
import { goalRoadmap, mergeGoalUpdates, nowChapter, upcomingBeats } from '../src/shared/goals'
import type { AiGoalUpdate, ChapterMeta, Character, CharacterGoal, PlanSection } from '../src/shared/types'

const chapters = ['c1', 'c2', 'c3']
const index = (id: string) => chapters.indexOf(id)
let n = 0
const makeId = () => `id${++n}`
const goal = (over: Partial<CharacterGoal> = {}): CharacterGoal => ({
  id: 'g1',
  title: 'Find her brother',
  status: 'active',
  statusBy: 'ai',
  notes: '',
  steps: [],
  ...over
})
const update = (over: Partial<AiGoalUpdate> = {}): AiGoalUpdate => ({
  id: null,
  title: 'Find her brother',
  status: null,
  step: { text: 'Got a letter.', kind: 'progress' },
  ...over
})

describe('merging AI goal updates', () => {
  it('creates a goal and adds a step tied to the chapter', () => {
    const out = mergeGoalUpdates([], [update()], 'c1', index, makeId)
    expect(out).toHaveLength(1)
    expect(out[0].steps).toEqual([expect.objectContaining({ text: 'Got a letter.', kind: 'progress', chapterId: 'c1', by: 'ai' })])
  })

  it('matches goals by title, case-insensitively', () => {
    const out = mergeGoalUpdates([goal()], [update({ title: 'find her BROTHER ' })], 'c2', index, makeId)
    expect(out).toHaveLength(1)
    expect(out[0].steps).toHaveLength(1)
  })

  it('a re-read of a chapter replaces its own AI step but keeps yours', () => {
    const mine = { id: 's1', text: 'My note.', kind: 'setback' as const, chapterId: 'c1', by: 'user' as const }
    const first = mergeGoalUpdates([goal({ steps: [mine] })], [update()], 'c1', index, makeId)
    const again = mergeGoalUpdates(first, [update({ step: { text: 'Read the letter.', kind: 'progress' } })], 'c1', index, makeId)
    expect(again[0].steps.map((s) => s.text)).toEqual(['My note.', 'Read the letter.'])
  })

  it('returns the same array when nothing changes', () => {
    const first = mergeGoalUpdates([goal()], [update()], 'c1', index, makeId)
    expect(mergeGoalUpdates(first, [update()], 'c1', index, makeId)).toBe(first)
  })

  it('never changes a status you set yourself', () => {
    const out = mergeGoalUpdates([goal({ status: 'given-up', statusBy: 'user' })], [update({ status: 'reached' })], 'c3', index, makeId)
    expect(out[0].status).toBe('given-up')
  })

  it('an earlier chapter cannot reopen a goal settled later', () => {
    const later = { id: 's9', text: 'Found him.', kind: 'progress' as const, chapterId: 'c3', by: 'ai' as const }
    const out = mergeGoalUpdates([goal({ status: 'reached', steps: [later] })], [update({ status: 'active' })], 'c1', index, makeId)
    expect(out[0].status).toBe('reached')
    const done = mergeGoalUpdates([goal()], [update({ status: 'reached' })], 'c3', index, makeId)
    expect(done[0].status).toBe('reached')
  })
})

describe('roadmap', () => {
  const steps: CharacterGoal['steps'] = [
    { id: 'a', text: 'Won', kind: 'progress', chapterId: 'c3', by: 'user' },
    { id: 'b', text: 'Lost', kind: 'setback', chapterId: 'c2', by: 'user' },
    { id: 'c', text: 'Start', kind: 'progress', chapterId: 'c1', by: 'user' },
    { id: 'd', text: 'Someday', kind: 'turn', chapterId: null, by: 'user' },
    { id: 'p2', text: 'Final fight', kind: 'progress', chapterId: 'c3', by: 'user', planned: true },
    { id: 'p1', text: 'Find the key', kind: 'progress', chapterId: null, by: 'user', planned: true },
    { id: 'p0', text: 'Meet the guide', kind: 'turn', chapterId: 'c2', by: 'user', planned: true }
  ]

  it('puts what happened in book order behind, and planned steps ahead', () => {
    const { done, planned } = goalRoadmap(goal({ steps }), chapters)
    expect(done.map((s) => s.id)).toEqual(['c', 'b', 'a', 'd'])
    expect(planned.map((s) => s.id)).toEqual(['p0', 'p2', 'p1'])
  })

  it('a reached goal has no road ahead', () => {
    expect(goalRoadmap(goal({ steps, status: 'reached' }), chapters).planned).toEqual([])
  })

  it('now is the last chapter with words in it', () => {
    const ch = (id: string, wordCount: number) => ({ id, wordCount }) as ChapterMeta
    expect(nowChapter([ch('c1', 10), ch('c2', 300), ch('c3', 0)])?.id).toBe('c2')
    expect(nowChapter([ch('c1', 0)])).toBeNull()
  })

  it('finds planned outline beats that name the character, by alias too', () => {
    const mira = { name: 'Mira Vale', aliases: ['The Ember'] } as Character
    const beat = (id: string, title: string, status: 'planned' | 'written' = 'planned') => ({ id, title, description: '', status, chapterIds: [] })
    const plan = [
      { id: 's2', title: 'Act 2', order: 2, beats: [beat('b3', 'The Ember returns')] },
      { id: 's1', title: 'Act 1', order: 1, beats: [beat('b1', 'Mira meets Tobin'), beat('b2', 'Tobin alone'), beat('b0', 'Mira leaves', 'written'), beat('b4', 'Miranda sings')] }
    ] as PlanSection[]
    expect(upcomingBeats(mira, plan).map((x) => `${x.part}: ${x.beat.id}`)).toEqual(['Act 1: b1', 'Act 2: b3'])
  })
})
