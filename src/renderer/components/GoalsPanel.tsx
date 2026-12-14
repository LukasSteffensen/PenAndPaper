// The Goals tab of a character sheet: each goal with its progress track, its steps through the chapters and
// its status. Edits go through useEntities.update, so they autosave and are stamped as your own.
import { useState } from 'react'
import { GOAL_STATUSES, GOAL_STEP_KINDS } from '../../shared/types'
import type { Character, CharacterGoal, GoalStatus, GoalStep, GoalStepKind } from '../../shared/types'
import { stepsInBookOrder } from '../../shared/goals'
import { useEntities } from '../entities'
import { newId, useApp } from '../store'
import { GoalTrack, KIND_LABEL, STATUS_LABEL, StepMarker } from './GoalTrack'
import { Icon } from './Icons'

export function newGoal(title = 'New goal'): CharacterGoal {
  return { id: newId(), title, status: 'active', statusBy: 'user', notes: '', steps: [] }
}

export function GoalsPanel({ character: c }: { character: Character }) {
  const goals = c.goals ?? []
  const setGoals = (next: CharacterGoal[]) => useEntities.getState().update('characters', c.id, { goals: next })
  const setGoal = (id: string, patch: Partial<CharacterGoal>) => setGoals(goals.map((g) => (g.id === id ? { ...g, ...patch } : g)))

  return (
    <div className="goals-panel">
      <div className="sidebar-section-title goals-head">
        <span>Goals</span>
        <button className="ghost" onClick={() => setGoals([...goals, newGoal()])}>
          <Icon.plus /> Add goal
        </button>
      </div>
      {goals.length === 0 && (
        <div className="goals-empty">
          <p className="hint">
            Track what {c.name || 'this character'} wants, step by step through the chapters. Each step of progress
            lifts the line, each setback drops it.
          </p>
          {c.currentGoal.trim() && (
            <button className="primary" onClick={() => setGoals([{ ...newGoal(firstLine(c.currentGoal)), notes: c.goalProgress }])}>
              Start tracking “{firstLine(c.currentGoal)}”
            </button>
          )}
        </div>
      )}
      {goals.map((g) => (
        <GoalCard
          key={g.id}
          goal={g}
          onChange={(patch) => setGoal(g.id, patch)}
          onDelete={() => {
            if (!confirm(`Remove the goal “${g.title}” and its ${g.steps.length} step(s)?`)) return
            setGoals(goals.filter((x) => x.id !== g.id))
          }}
        />
      ))}
    </div>
  )
}

const firstLine = (s: string) => s.trim().split('\n')[0].slice(0, 80)

function GoalCard({ goal: g, onChange, onDelete }: { goal: CharacterGoal; onChange(p: Partial<CharacterGoal>): void; onDelete(): void }) {
  const chapters = useApp((s) => s.project?.meta.chapters ?? [])
  const ids = chapters.map((ch) => ch.id)
  const [showNotes, setShowNotes] = useState(!!g.notes.trim())
  const steps = stepsInBookOrder(g, ids)
  const setStep = (id: string, patch: Partial<GoalStep>) =>
    // Editing a step the AI added makes it yours, so a re-read of its chapter leaves it alone.
    onChange({ steps: g.steps.map((s) => (s.id === id ? { ...s, ...patch, by: 'user' } : s)) })
  const addStep = () => {
    const lastChapter = steps.filter((s) => s.chapterId).pop()?.chapterId ?? ids[0] ?? null
    onChange({ steps: [...g.steps, { id: newId(), text: '', kind: 'progress', chapterId: lastChapter, by: 'user' }] })
  }

  return (
    <section className={`goal-card ${g.status}`}>
      <header className="goal-card-head">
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

      <GoalTrack goal={g} chapters={chapters} />

      <ol className="goal-steps">
        {steps.map((s) => (
          <li key={s.id} className="goal-step">
            <svg width="18" height="18" viewBox="-9 -9 18 18" aria-hidden="true">
              <StepMarker kind={s.kind} size={6} />
            </svg>
            <select title="Kind of step" value={s.kind} onChange={(e) => setStep(s.id, { kind: e.target.value as GoalStepKind })}>
              {GOAL_STEP_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </select>
            <input
              className="goal-step-text"
              value={s.text}
              placeholder="What happened?"
              autoFocus={!s.text}
              onChange={(e) => setStep(s.id, { text: e.target.value })}
            />
            <select
              title="Chapter"
              className="goal-step-chapter"
              value={s.chapterId ?? ''}
              onChange={(e) => setStep(s.id, { chapterId: e.target.value || null })}
            >
              <option value="">No chapter</option>
              {chapters.map((ch, i) => (
                <option key={ch.id} value={ch.id}>
                  {i + 1}. {ch.title}
                </option>
              ))}
            </select>
            {s.by === 'ai' && <span className="source-tag ai">AI</span>}
            <button className="icon" title="Remove step" onClick={() => onChange({ steps: g.steps.filter((x) => x.id !== s.id) })}>
              ×
            </button>
          </li>
        ))}
      </ol>
      <div className="goal-actions">
        <button className="ghost" onClick={addStep}>
          <Icon.plus /> Add step
        </button>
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
