import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AiReadResult, OpenedProject, PenApi } from '../src/shared/types'
import { DEFAULT_SETTINGS } from '../src/shared/types'

// The renderer stores talk to window.api; give them an in-memory stand-in.
const writes: string[] = []
const fakeApi = {
  entities: { write: vi.fn(async (_p: string, kind: string) => void writes.push(kind)), remove: vi.fn(async () => {}), list: vi.fn(async () => []) },
  project: { saveMeta: vi.fn(async () => {}) },
  settings: { set: vi.fn(async () => {}) },
  chapter: {
    read: vi.fn(() => {
      throw new Error('AI code must not read chapters in the renderer')
    }),
    write: vi.fn(() => {
      throw new Error('AI code must never write chapters')
    }),
    remove: vi.fn(() => {
      throw new Error('AI code must never remove chapters')
    })
  }
} as unknown as PenApi
;(globalThis as unknown as { window: { api: PenApi } }).window = { api: fakeApi }

const { useApp } = await import('../src/renderer/store')
const { useEntities, newCharacter } = await import('../src/renderer/entities')
const { applyAiResult, undoRun, recordRun } = await import('../src/renderer/ai/apply')

const project: OpenedProject = {
  path: '/book',
  meta: {
    formatVersion: 1,
    id: 'b',
    title: 'Book',
    author: '',
    language: 'en-US',
    wordTarget: 1000,
    customWords: [],
    createdAt: '',
    updatedAt: '',
    chapters: ['c1', 'c2', 'c3'].map((id, i) => ({
      id,
      title: `Chapter ${i + 1}`,
      summary: '',
      notes: '',
      status: 'draft' as const,
      wordCount: 100,
      createdAt: '',
      updatedAt: ''
    }))
  }
}

const empty: AiReadResult = { chapterSummary: '', characters: [], lore: [], places: [], beatsHappened: [] }
const char = (over: Partial<AiReadResult['characters'][number]>) => ({
  id: null,
  name: 'Mira',
  aliases: null,
  role: null,
  generalInfo: null,
  equipment: null,
  location: null,
  currentGoal: null,
  goalProgress: null,
  goals: null,
  ...over
})

beforeEach(() => {
  useApp.setState({ project: structuredClone(project), settings: { ...DEFAULT_SETTINGS, ai: { ...DEFAULT_SETTINGS.ai, provider: 'claude' } } })
  useEntities.setState({ characters: [], lore: [], places: [], plan: [], 'ai-history': [] })
})

describe('applying AI results', () => {
  it('creates new characters, lore and places and fills the chapter summary', () => {
    const changes = applyAiResult('c1', {
      ...empty,
      chapterSummary: 'Mira leaves home.',
      characters: [char({ location: 'The Ashen Keep', equipment: ['Sword'] })],
      lore: [{ id: null, title: 'The Ember Order', category: 'Faction', content: 'Knights.', tags: null }],
      places: [{ id: null, name: 'The Ashen Keep', description: 'A ruin.' }]
    })
    const s = useEntities.getState()
    expect(s.characters[0]).toMatchObject({ name: 'Mira', location: 'The Ashen Keep', equipment: ['Sword'] })
    expect(s.characters[0].fieldSources.location).toMatchObject({ by: 'ai', chapterId: 'c1' })
    expect(s.lore[0]).toMatchObject({ title: 'The Ember Order', category: 'Faction' })
    expect(s.places[0]).toMatchObject({ name: 'The Ashen Keep', x: null })
    expect(useApp.getState().project!.meta.chapters[0].summary).toBe('Mira leaves home.')
    expect(changes.length).toBeGreaterThan(4)
  })

  it('matches existing characters by alias', () => {
    const c = { ...newCharacter('Mira Dragn'), aliases: ['The Ember'] }
    useEntities.setState({ characters: [c] })
    applyAiResult('c1', { ...empty, characters: [char({ name: 'the ember', currentGoal: 'Find her brother' })] })
    expect(useEntities.getState().characters).toHaveLength(1)
    expect(useEntities.getState().characters[0].currentGoal).toBe('Find her brother')
  })

  it('does not let an earlier chapter overwrite the current location set by a later one', () => {
    applyAiResult('c3', { ...empty, characters: [char({ location: 'The Sea' })] })
    applyAiResult('c1', { ...empty, characters: [char({ location: 'Home', role: 'Protagonist' })] })
    const m = useEntities.getState().characters[0]
    expect(m.location).toBe('The Sea')
    expect(m.role).toBe('Protagonist')
  })

  it('never overwrites a summary you wrote yourself', () => {
    useApp.getState().updateChapter('c2', { summary: 'My own summary' })
    applyAiResult('c2', { ...empty, chapterSummary: 'AI summary' })
    expect(useApp.getState().project!.meta.chapters[1].summary).toBe('My own summary')
  })

  it('undo restores fields and removes created items, but keeps your later edits', async () => {
    const existing = { ...newCharacter('Mira'), location: 'Home' }
    useEntities.setState({ characters: [existing] })
    const changes = applyAiResult('c1', {
      ...empty,
      characters: [char({ id: existing.id, location: 'Forest', currentGoal: 'Escape' }), char({ name: 'Tobin', role: 'Brother' })]
    })
    const run = recordRun('c1', 'test', changes)
    useEntities.getState().update('characters', existing.id, { currentGoal: 'My edit' })
    const skipped = await undoRun(run)
    const chars = useEntities.getState().characters
    expect(chars).toHaveLength(1)
    expect(chars[0].location).toBe('Home')
    expect(chars[0].currentGoal).toBe('My edit')
    expect(skipped).toBe(1)
  })
})

describe('the AI never touches the manuscript', () => {
  it('reader code in the main process only imports read functions', () => {
    const dir = path.resolve('electron/ai')
    for (const f of readdirSync(dir)) {
      const src = readFileSync(path.join(dir, f), 'utf8')
      expect(src, f).not.toMatch(/\b(writeChapter|removeChapter|saveMeta|writeEntity|removeEntity|writeFile|rename|rm|unlink)\b\s*\(/)
      expect(src, f).not.toMatch(/from ['"]node:fs|from ['"]fs['"]/)
    }
  })
  it('the applier has no access to chapter text', () => {
    const src = readFileSync(path.resolve('src/renderer/ai/apply.ts'), 'utf8')
    expect(src).not.toMatch(/api\(\)\.chapter|\.chapter\.(read|write|remove)/)
    expect(src).not.toMatch(/editor|ProseMirror|tiptap/i)
  })
  it('the output schema has no field for manuscript text', async () => {
    const { AiReadSchema } = await import('../electron/ai/schema')
    expect(Object.keys(AiReadSchema.shape).sort()).toEqual(['beatsHappened', 'chapterSummary', 'characters', 'lore', 'places'])
  })
})

describe('long books', () => {
  it('measures how much a chapter changed in words', async () => {
    const { changedWordCount } = await import('../src/shared/diff')
    expect(changedWordCount('', 'one two three')).toBe(3)
    expect(changedWordCount('the cat sat on the mat', 'the cat sat on the mat')).toBe(0)
    expect(changedWordCount('the cat sat on the mat', 'on the mat the cat sat')).toBe(0)
    expect(changedWordCount('the cat sat', 'the dog sat quietly')).toBe(2)
  })

  it('sends only notes the chapter mentions, by whole word', async () => {
    const { mentionChecker, firstSentence } = await import('../electron/ai/context')
    const has = mentionChecker('Mira drew her sword. "Tobin!" she cried at the Ashen Keep.')
    expect(has(['Mira Dragn', 'Mira'])).toBe(true)
    expect(has(['Ashen Keep'])).toBe(true)
    expect(has(['Tob'])).toBe(false)
    expect(has(['Ember Order'])).toBe(false)
    expect(firstSentence('She left. Then more happened.')).toBe('She left.')
  })

  it('appends to notes the model only saw by name instead of replacing them', async () => {
    const { protectUnseenText } = await import('../electron/ai/context')
    const tobin = { ...newCharacter('Tobin'), generalInfo: 'Mira’s younger brother.' }
    const out = protectUnseenText(
      { ...empty, characters: [char({ name: 'Tobin', generalInfo: 'Has a scar on his cheek.' })] },
      new Set(),
      { characters: [tobin], lore: [], places: [] }
    )
    expect(out.characters[0].id).toBe(tobin.id)
    expect(out.characters[0].generalInfo).toBe('Mira’s younger brother.\n\nHas a scar on his cheek.')
    const seen = protectUnseenText(
      { ...empty, characters: [char({ id: tobin.id, name: 'Tobin', generalInfo: 'Rewritten.' })] },
      new Set([tobin.id]),
      { characters: [tobin], lore: [], places: [] }
    )
    expect(seen.characters[0].generalInfo).toBe('Rewritten.')
  })

  it('end-of-session mode reads only pending chapters that changed enough, in book order', async () => {
    const runner = await import('../src/renderer/ai/runner')
    const changed: Record<string, number> = { c1: 50, c2: 500, c3: 250 }
    let stop: (err: Error) => void = () => {}
    ;(fakeApi as unknown as { ai: object }).ai = {
      changedWords: vi.fn(async (_p: string, id: string) => changed[id]),
      readChapter: vi.fn(() => new Promise((_res, rej) => (stop = rej))) // held open; we only check the queue
    }
    useApp.setState({
      settings: { ...DEFAULT_SETTINGS, ai: { ...DEFAULT_SETTINGS.ai, provider: 'claude', autoMode: 'session', minChangedWords: 200 } }
    })
    useApp.getState().updateMeta((m) => ({ ...m, aiPending: ['c3', 'c1', 'c2'] }))
    await runner.endSession()
    await new Promise((r) => setTimeout(r, 0))
    const s = runner.useAi.getState()
    expect(s.status).toMatchObject({ state: 'reading', chapterId: 'c2' })
    expect(s.queue).toEqual(['c3'])
    runner.cancelAutoReads()
    stop(new Error('stopped'))
    await new Promise((r) => setTimeout(r, 0))
    runner.useAi.setState({ status: { state: 'idle' } })
  })

  it('manual mode never reads on its own', async () => {
    const runner = await import('../src/renderer/ai/runner')
    useApp.setState({ settings: { ...DEFAULT_SETTINGS, ai: { ...DEFAULT_SETTINGS.ai, provider: 'claude', autoMode: 'manual' } } })
    useApp.getState().updateMeta((m) => ({ ...m, aiPending: ['c1'] }))
    await runner.endSession()
    expect(runner.useAi.getState().status.state).toBe('idle')
  })
})

describe('characters and cost', () => {
  it('counts how often a character is named, without double counting full and first names', async () => {
    const { countMentions } = await import('../src/shared/mentions')
    const text = 'Mira Vale ran. Mira stopped. "The Ember" waved at Miranda.'
    expect(countMentions(text, ['Mira Vale', 'Mira'])).toBe(2)
    expect(countMentions(text, ['the ember'])).toBe(1)
    expect(countMentions(text, ['Tobin'])).toBe(0)
  })

  it('fills goal progress, and a read of an earlier chapter does not overwrite a later one', () => {
    applyAiResult('c3', { ...empty, characters: [char({ goalProgress: 'Found the map.' })] })
    applyAiResult('c1', { ...empty, characters: [char({ goalProgress: 'Set out.' })] })
    expect(useEntities.getState().characters[0].goalProgress).toBe('Found the map.')
  })

  it('adds goal steps from the chapter it read, and undo takes them away again but keeps your goals', async () => {
    const c = newCharacter('Mira')
    c.goals = [{ id: 'g1', title: 'Find her brother', status: 'active', statusBy: 'user', notes: '', steps: [] }]
    useEntities.setState({ characters: [c] })
    const goals = [{ id: 'g1', title: 'Find her brother', status: 'reached' as const, step: { text: 'Found him.', kind: 'progress' as const } }]
    const changes = applyAiResult('c2', { ...empty, characters: [char({ goals })] })
    const after = useEntities.getState().characters[0].goals[0]
    expect(after.steps).toEqual([expect.objectContaining({ text: 'Found him.', chapterId: 'c2', by: 'ai' })])
    expect(after.status).toBe('active') // you set the status yourself, so the AI leaves it
    expect(changes.some((ch) => ch.field === 'goals')).toBe(true)
    await undoRun(recordRun('c2', 'm', changes))
    expect(useEntities.getState().characters[0].goals).toEqual(c.goals)
  })

  it('older characters without goals still take AI goal updates', () => {
    const c = newCharacter('Mira') as Partial<ReturnType<typeof newCharacter>>
    delete c.goals
    useEntities.setState({ characters: [c as ReturnType<typeof newCharacter>] })
    applyAiResult('c1', { ...empty, characters: [char({ goals: [{ id: null, title: 'Leave home', status: null, step: null }] })] })
    expect(useEntities.getState().characters[0].goals.map((g) => g.title)).toEqual(['Leave home'])
  })

  it('works out what a read cost from the reported tokens', async () => {
    const { usageCost, formatUsd } = await import('../src/shared/pricing')
    const usd = usageCost('claude-opus-5-5', { inputTokens: 1_000_000, outputTokens: 100_000, cacheWriteTokens: 0, cacheReadTokens: 0 })
    expect(usd).toBeCloseTo(6)
    expect(formatUsd(0.031)).toBe('$0.03')
    expect(formatUsd(0.004)).toBe('under $0.01')
  })

  it('records the cost of each read and adds it to the session total', async () => {
    const runner = await import('../src/renderer/ai/runner')
    runner.useAi.setState({ sessionCostUsd: 0, status: { state: 'idle' } })
    ;(fakeApi as unknown as { ai: object }).ai = {
      readChapter: vi.fn(async () => ({ result: empty, textHash: 'h', model: 'claude-opus-5-5', costUsd: 0.03 }))
    }
    ;(fakeApi as unknown as { chapter: object }).chapter = { ...fakeApi.chapter }
    useApp.setState({ flushAll: async () => {} } as never)
    runner.readChapters(['c1'])
    await vi.waitFor(() => expect(runner.useAi.getState().status.state).toBe('done'))
    const status = runner.useAi.getState().status as { run: { costUsd?: number } }
    expect(status.run.costUsd).toBe(0.03)
    expect(runner.useAi.getState().sessionCostUsd).toBeCloseTo(0.03)
    expect(runner.estimateLabel(['c1'])).toMatch(/\$|under/)
  })
})
