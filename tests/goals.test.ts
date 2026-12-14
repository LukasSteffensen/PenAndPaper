// Character goals: merging the AI reader's goal updates and laying steps out along the chapters.
import { describe, expect, it } from 'vitest'
import { goalTrack, mergeGoalUpdates, stepsInBookOrder } from '../src/shared/goals'
import type { AiGoalUpdate, CharacterGoal } from '../src/shared/types'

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

describe('progress track', () => {
  it('orders steps by chapter and rises with progress, falls with setbacks', () => {
    const g = goal({
      steps: [
        { id: 'a', text: 'Won', kind: 'progress', chapterId: 'c3', by: 'user' },
        { id: 'b', text: 'Lost', kind: 'setback', chapterId: 'c2', by: 'user' },
        { id: 'c', text: 'Start', kind: 'progress', chapterId: 'c1', by: 'user' },
        { id: 'd', text: 'Someday', kind: 'turn', chapterId: null, by: 'user' },
        { id: 'e', text: 'Gone', kind: 'progress', chapterId: 'deleted', by: 'user' }
      ]
    })
    const { points, unplaced } = goalTrack(g, chapters)
    expect(points.map((p) => [p.step.id, p.chapterIndex, p.level])).toEqual([
      ['c', 0, 1],
      ['b', 1, 0],
      ['a', 2, 1]
    ])
    expect(unplaced.map((s) => s.id)).toEqual(['d', 'e'])
    expect(stepsInBookOrder(g, chapters).map((s) => s.id)).toEqual(['c', 'b', 'a', 'd', 'e'])
  })
})
