// The book-wide goals timeline: every character's goals as rows, the chapters as columns, so you can see how
// the arcs line up. Read-only; clicking a goal opens it on the character's Goals tab.
import { useMemo, useState, type ReactNode } from 'react'
import type { GoalStatus } from '../../shared/types'
import { useEntities } from '../entities'
import { useApp } from '../store'
import { GoalTimelineRow, KIND_LABEL, STATUS_LABEL, StepMarker, timelineCol } from './GoalTrack'

type Filter = 'all' | GoalStatus

export function GoalsTimeline({ header, onOpen }: { header: ReactNode; onOpen(characterId: string): void }) {
  const characters = useEntities((s) => s.characters)
  const chapters = useApp((s) => s.project?.meta.chapters ?? [])
  const [filter, setFilter] = useState<Filter>('all')
  const ids = useMemo(() => chapters.map((c) => c.id), [chapters])

  const rows = useMemo(
    () =>
      [...characters]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((c) => ({ c, goals: (c.goals ?? []).filter((g) => filter === 'all' || g.status === filter) }))
        .filter((r) => r.goals.length > 0),
    [characters, filter]
  )
  const total = characters.reduce((n, c) => n + (c.goals?.length ?? 0), 0)
  const col = timelineCol(chapters.length)
  const width = chapters.length * col
  const cells = { width, backgroundSize: `${col}px 100%` }

  return (
    <div className="timeline-module">
      <header className="timeline-head">
        <div>
          <h1 className="book-title">Goals timeline</h1>
          <p className="book-author">
            {total} goal{total === 1 ? '' : 's'} across {chapters.length} chapter{chapters.length === 1 ? '' : 's'}
          </p>
        </div>
        {header}
        <select className="timeline-filter" title="Show goals" value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
          <option value="all">All goals</option>
          <option value="active">Active</option>
          <option value="reached">Reached</option>
          <option value="given-up">Given up</option>
        </select>
        <div className="timeline-legend" aria-label="Legend">
          {(['progress', 'setback', 'turn'] as const).map((k) => (
            <span key={k}>
              <svg width="14" height="14" viewBox="-7 -7 14 14" aria-hidden="true">
                <StepMarker kind={k} size={5} />
              </svg>
              {KIND_LABEL[k]}
            </span>
          ))}
        </div>
      </header>

      {rows.length === 0 ? (
        <div className="empty-editor">
          <p>
            {total === 0
              ? 'No goals yet. Open a character and add goals on its Goals tab.'
              : 'No goals match this filter.'}
          </p>
        </div>
      ) : (
        <div className="timeline-scroll">
          <div className="timeline-grid" style={{ width: width + 260 }}>
            <div className="timeline-row timeline-axis">
              <div className="timeline-label" />
              <div className="timeline-cells" style={{ width }}>
                {chapters.map((ch, i) => (
                  <span key={ch.id} className="timeline-chapter" style={{ width: col }} title={ch.title}>
                    {i + 1}
                  </span>
                ))}
              </div>
            </div>
            {rows.map(({ c, goals }) => (
              <div key={c.id} className="timeline-group">
                <div className="timeline-row timeline-character">
                  <div className="timeline-label">{c.name || 'Unnamed'}</div>
                </div>
                {goals.map((g) => (
                  <button
                    key={g.id}
                    className={`timeline-row timeline-goal ${g.status}`}
                    title={`Open ${c.name}'s goals`}
                    onClick={() => onOpen(c.id)}
                  >
                    <span className="timeline-label">
                      <span className="timeline-goal-title">{g.title || 'Untitled goal'}</span>
                      <span className={`goal-status-badge ${g.status}`}>{STATUS_LABEL[g.status]}</span>
                    </span>
                    <span className="timeline-cells" style={cells}>
                      <GoalTimelineRow goal={g} chapterIds={ids} col={col} />
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
