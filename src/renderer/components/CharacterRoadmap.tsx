// The Roadmap tab of a character: one road per goal, read left to right. Steps that happened come first,
// then where the character is now (from the sheet), then the steps you planned and the goal as the
// destination. Upcoming outline beats that name the character are shown below. Edits autosave through
// useEntities.update, so they are stamped as your own.
import { useState } from 'react'
import { GOAL_STATUSES, GOAL_STEP_KINDS } from '../../shared/types'
import type { ChapterMeta, Character, CharacterGoal, GoalStatus, GoalStep, GoalStepKind } from '../../shared/types'
import { goalRoadmap, nowChapter, upcomingBeats } from '../../shared/goals'
import { useEntities } from '../entities'
import { newId, useApp } from '../store'
import { SourceTag } from './CharactersModule'
import { Icon } from './Icons'

const KIND_LABEL: Record<GoalStepKind, string> = { progress: 'Progress', setback: 'Setback', turn: 'Turning point' }
const KIND_ICON: Record<GoalStepKind, string> = { progress: '▲', setback: '▼', turn: '◆' }
const STATUS_LABEL: Record<GoalStatus, string> = { active: 'Still going', reached: 'Reached', 'given-up': 'Given up' }

export const newGoal = (title = 'New goal'): CharacterGoal => ({
  id: newId(),
  title,
  status: 'active',
  statusBy: 'user',
  notes: '',
  steps: []
})

const firstLine = (s: string) => s.trim().split('\n')[0].slice(0, 80)

export function CharacterRoadmap({ character: c }: { character: Character }) {
  const chapters = useApp((s) => s.project?.meta.chapters ?? [])
  const plan = useEntities((s) => s.plan)
  const update = useEntities.getState().update
  const goals = c.goals ?? []
  const setGoals = (next: CharacterGoal[]) => update('characters', c.id, { goals: next })
  const now = nowChapter(chapters)
  const beats = upcomingBeats(c, plan)
  const name = c.name || 'This character'

  return (
    <div className="roadmap">
      <section className="roadmap-now">
        <div className="roadmap-now-label">
          <span className="now-pin">Now</span>
          <span>
            Where {name} is{now ? ` after ${chapterLabel(chapters, now.id)}` : ''}
          </span>
        </div>
        <div className="roadmap-now-fields">
          <label className="field">
            <span className="field-head">
              Location <SourceTag source={c.fieldSources.location} />
            </span>
            <input value={c.location} placeholder="Where are they now?" onChange={(e) => update('characters', c.id, { location: e.target.value })} />
          </label>
          <label className="field">
            <span className="field-head">
              Current goal <SourceTag source={c.fieldSources.currentGoal} />
            </span>
            <textarea
              rows={3}
              value={c.currentGoal}
              placeholder="What do they want right now?"
              onChange={(e) => update('characters', c.id, { currentGoal: e.target.value })}
            />
          </label>
          <label className="field">
            <span className="field-head">
              Goal progress in words <SourceTag source={c.fieldSources.goalProgress} />
            </span>
            <textarea
              rows={3}
              value={c.goalProgress}
              placeholder="Steps taken, setbacks, goals reached or given up…"
              onChange={(e) => update('characters', c.id, { goalProgress: e.target.value })}
            />
          </label>
        </div>
      </section>

      <div className="roadmap-goals-head">
        <h2>Goals</h2>
        <button className="ghost" onClick={() => setGoals([...goals, newGoal()])}>
          <Icon.plus /> Add goal
        </button>
      </div>

      {goals.length === 0 && (
        <div className="goals-empty">
          <p className="hint">
            Give {name} a goal and their roadmap appears here: the big steps that already happened, where they are
            now, and what you plan next, up to the goal itself.
          </p>
          {c.currentGoal.trim() && (
            <button className="primary" onClick={() => setGoals([{ ...newGoal(firstLine(c.currentGoal)), notes: c.goalProgress }])}>
              Start a roadmap for “{firstLine(c.currentGoal)}”
            </button>
          )}
        </div>
      )}

      {goals.map((g) => (
        <GoalRoad
          key={g.id}
          goal={g}
          chapters={chapters}
          nowId={now?.id ?? null}
          onChange={(patch) => setGoals(goals.map((x) => (x.id === g.id ? { ...x, ...patch } : x)))}
          onDelete={() => {
            if (!confirm(`Remove the goal “${g.title}” and its ${g.steps.length} step(s)?`)) return
            setGoals(goals.filter((x) => x.id !== g.id))
          }}
        />
      ))}

      {beats.length > 0 && (
        <section className="road-section outline-road">
          <header className="road-head">
            <h3>Coming up in your outline</h3>
            <span className="hint">Planned beats that name {name}</span>
          </header>
          <div className="road">
            {beats.map(({ part, beat }) => (
              <div key={beat.id} className="road-stop ahead">
                <span className="road-dot" />
                <div className="road-card beat-card">
                  <span className="road-card-meta">{part}</span>
                  <strong>{beat.title || 'Untitled beat'}</strong>
                  {beat.description && <p>{beat.description}</p>}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

function chapterLabel(chapters: ChapterMeta[], id: string | null) {
  const i = id ? chapters.findIndex((ch) => ch.id === id) : -1
  return i === -1 ? 'No chapter' : `Chapter ${i + 1}`
}

function GoalRoad(props: {
  goal: CharacterGoal
  chapters: ChapterMeta[]
  nowId: string | null
  onChange(p: Partial<CharacterGoal>): void
  onDelete(): void
}) {
  const { goal: g, chapters, nowId, onChange, onDelete } = props
  const [editing, setEditing] = useState<string | null>(null)
  const [showNotes, setShowNotes] = useState(!!g.notes.trim())
  const ids = chapters.map((ch) => ch.id)
  const { done, planned } = goalRoadmap(g, ids)
  const lastDone = done[done.length - 1]

  const setStep = (id: string, patch: Partial<GoalStep>) =>
    // Editing a step the AI added makes it yours, so a re-read of its chapter leaves it alone.
    onChange({ steps: g.steps.map((s) => (s.id === id ? { ...s, ...patch, by: 'user' } : s)) })
  const addStep = (isPlanned: boolean) => {
    const nowIndex = nowId ? ids.indexOf(nowId) : -1
    const chapterId = isPlanned ? (ids[nowIndex + 1] ?? null) : (nowId ?? ids[0] ?? null)
    const step: GoalStep = { id: newId(), text: '', kind: 'progress', chapterId, by: 'user', planned: isPlanned }
    onChange({ steps: [...g.steps, step] })
    setEditing(step.id)
  }

  const stop = (s: GoalStep) => (
    <div key={s.id} className={`road-stop ${s.planned ? 'ahead' : 'behind'}`}>
      <span className={`road-dot kind-${s.kind}`} />
      {editing === s.id ? (
        <StepEditor
          step={s}
          chapters={chapters}
          onChange={(patch) => setStep(s.id, patch)}
          onDone={() => setEditing(null)}
          onDelete={() => {
            onChange({ steps: g.steps.filter((x) => x.id !== s.id) })
            setEditing(null)
          }}
        />
      ) : (
        <button className={`road-card step-card kind-${s.kind}`} title="Edit this step" onClick={() => setEditing(s.id)}>
          <span className="road-card-meta">
            <span className={`kind-badge kind-${s.kind}`}>
              {KIND_ICON[s.kind]} {KIND_LABEL[s.kind]}
            </span>
            <span>{chapterLabel(chapters, s.chapterId)}</span>
            {s.by === 'ai' && <span className="source-tag ai">AI</span>}
          </span>
          <span className="step-text">{s.text || <em className="hint">Describe this step…</em>}</span>
        </button>
      )}
    </div>
  )

  const destination = (
    <div className={`road-stop destination ${g.status}`}>
      <span className="road-dot flag">{g.status === 'reached' ? '✓' : g.status === 'given-up' ? '✕' : '⚑'}</span>
      <div className="road-card destination-card">
        <span className="road-card-meta">{g.status === 'active' ? 'Destination' : STATUS_LABEL[g.status]}</span>
        <strong>{g.title || 'Untitled goal'}</strong>
        {g.status !== 'active' && lastDone?.chapterId && <span className="hint">{chapterLabel(chapters, lastDone.chapterId)}</span>}
      </div>
    </div>
  )

  return (
    <section className={`road-section ${g.status}`}>
      <header className="road-head">
        <input className="goal-title" value={g.title} placeholder="What do they want?" onChange={(e) => onChange({ title: e.target.value })} />
        <select
          className="goal-status"
          title="Goal status"
          value={g.status}
          onChange={(e) => onChange({ status: e.target.value as GoalStatus, statusBy: 'user' })}
        >
          {GOAL_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <button className="icon" title="Remove goal" onClick={onDelete}>
          <Icon.trash />
        </button>
      </header>

      <div className="road" aria-label={`Roadmap for ${g.title}`}>
        <div className="road-stop start behind">
          <span className="road-dot" />
          <span className="road-start-label">Start</span>
        </div>
        {done.map(stop)}
        {g.status === 'active' ? (
          <>
            <div className="road-stop now-stop">
              <span className="road-dot now" />
              <span className="now-pin">Now</span>
            </div>
            {planned.map(stop)}
            {destination}
          </>
        ) : (
          destination
        )}
      </div>

      <div className="goal-actions">
        <button className="ghost" onClick={() => addStep(false)}>
          <Icon.plus /> Add what happened
        </button>
        {g.status === 'active' && (
          <button className="ghost" onClick={() => addStep(true)}>
            <Icon.plus /> Plan a step
          </button>
        )}
        {!showNotes && (
          <button className="link" onClick={() => setShowNotes(true)}>
            Add notes
          </button>
        )}
      </div>
      {showNotes && (
        <textarea
          className="goal-notes"
          rows={3}
          value={g.notes}
          placeholder="Notes on this goal…"
          onChange={(e) => onChange({ notes: e.target.value })}
        />
      )}
    </section>
  )
}

function StepEditor(props: {
  step: GoalStep
  chapters: ChapterMeta[]
  onChange(p: Partial<GoalStep>): void
  onDone(): void
  onDelete(): void
}) {
  const { step: s, chapters, onChange, onDone, onDelete } = props
  return (
    <div className="road-card step-editor">
      <select title="Kind of step" value={s.kind} onChange={(e) => onChange({ kind: e.target.value as GoalStepKind })}>
        {GOAL_STEP_KINDS.map((k) => (
          <option key={k} value={k}>
            {KIND_ICON[k]} {KIND_LABEL[k]}
          </option>
        ))}
      </select>
      <textarea
        className="step-text-input"
        rows={3}
        autoFocus
        value={s.text}
        placeholder={s.planned ? 'What should happen?' : 'What happened?'}
        onChange={(e) => onChange({ text: e.target.value })}
      />
      <select title="Chapter" value={s.chapterId ?? ''} onChange={(e) => onChange({ chapterId: e.target.value || null })}>
        <option value="">No chapter</option>
        {chapters.map((ch, i) => (
          <option key={ch.id} value={ch.id}>
            {i + 1}. {ch.title}
          </option>
        ))}
      </select>
      <label className="check">
        <input type="checkbox" checked={!!s.planned} onChange={(e) => onChange({ planned: e.target.checked })} /> Planned, not written yet
      </label>
      <div className="step-editor-actions">
        <button className="primary" onClick={onDone}>
          Done
        </button>
        <button className="link danger" onClick={onDelete}>
          Remove
        </button>
      </div>
    </div>
  )
}
