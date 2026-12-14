// Drawings of a character goal's progress: the step-by-step track on the character sheet, and the compact
// row used by the book-wide goals timeline. Both read the same goal data; neither edits it.
import type { ChapterMeta, CharacterGoal, GoalStepKind } from '../../shared/types'
import { goalTrack } from '../../shared/goals'

export const KIND_LABEL: Record<GoalStepKind, string> = { progress: 'Progress', setback: 'Setback', turn: 'Turning point' }
export const STATUS_LABEL = { active: 'Active', reached: 'Reached', 'given-up': 'Given up' } as const

/** A step marker centred on 0,0: an up arrow for progress, a down arrow for a setback, a diamond for a turn. */
export function StepMarker({ kind, size = 7 }: { kind: GoalStepKind; size?: number }) {
  const s = size
  const d =
    kind === 'progress'
      ? `M0 ${-s} L${s} ${s * 0.7} L${-s} ${s * 0.7} Z`
      : kind === 'setback'
        ? `M0 ${s} L${s} ${-s * 0.7} L${-s} ${-s * 0.7} Z`
        : `M0 ${-s} L${s} 0 L0 ${s} L${-s} 0 Z`
  return <path d={d} className={`goal-marker ${kind}`} />
}

function EndMarker({ status }: { status: CharacterGoal['status'] }) {
  if (status === 'reached') {
    return (
      <g className="goal-end reached">
        <circle r="9" />
        <path d="M-4 0 L-1 3 L4 -3" />
      </g>
    )
  }
  if (status === 'given-up') {
    return (
      <g className="goal-end given-up">
        <circle r="9" />
        <path d="M-3.5 -3.5 L3.5 3.5 M3.5 -3.5 L-3.5 3.5" />
      </g>
    )
  }
  return null
}

const pct = (i: number, n: number) => `${((i + 0.5) / Math.max(n, 1)) * 100}%`

/**
 * The goal's path through the book: one column per chapter, rising with each step of progress and falling
 * with each setback. Ends with a tick when the goal was reached, a cross when it was given up.
 */
export function GoalTrack({ goal, chapters }: { goal: CharacterGoal; chapters: ChapterMeta[] }) {
  const ids = chapters.map((c) => c.id)
  const { points } = goalTrack(goal, ids)
  const n = chapters.length
  const height = 96
  const pad = 16
  const levels = [0, ...points.map((p) => p.level)]
  const min = Math.min(...levels)
  const max = Math.max(...levels)
  const y = (level: number) => (max === min ? height / 2 : pad + ((max - level) / (max - min)) * (height - pad * 2))
  // Show every chapter number while they fit, otherwise every k-th one.
  const every = n <= 24 ? 1 : Math.ceil(n / 24)

  if (!n) return <p className="hint">Add chapters to see this goal's progress across the book.</p>

  return (
    <div className="goal-track">
      <svg width="100%" height={height + 18} role="img" aria-label={`Progress of “${goal.title}” across the chapters`}>
        {chapters.map((c, i) => (
          <line key={c.id} className="goal-col" x1={pct(i, n)} x2={pct(i, n)} y1={4} y2={height - 4} />
        ))}
        <line className="goal-zero" x1="0" x2="100%" y1={y(0)} y2={y(0)} />
        {points.map((p, i) => {
          const prev = i === 0 ? { chapterIndex: points[0].chapterIndex, level: 0 } : points[i - 1]
          return (
            <g key={`seg-${p.step.id}`}>
              <line className="goal-path" x1={pct(prev.chapterIndex, n)} x2={pct(p.chapterIndex, n)} y1={y(prev.level)} y2={y(prev.level)} />
              <line className="goal-path" x1={pct(p.chapterIndex, n)} x2={pct(p.chapterIndex, n)} y1={y(prev.level)} y2={y(p.level)} />
            </g>
          )
        })}
        {points.map((p) => (
          <svg key={p.step.id} x={pct(p.chapterIndex, n)} y={y(p.level)} overflow="visible">
            <title>{`${chapters[p.chapterIndex].title}: ${KIND_LABEL[p.step.kind]}. ${p.step.text}`}</title>
            <StepMarker kind={p.step.kind} />
          </svg>
        ))}
        {points.length > 0 && goal.status !== 'active' && (
          <svg x={pct(points[points.length - 1].chapterIndex, n)} y={y(points[points.length - 1].level)} overflow="visible">
            <g transform="translate(16 0)">
              <EndMarker status={goal.status} />
            </g>
          </svg>
        )}
        {chapters.map((c, i) =>
          i % every === 0 || i === n - 1 ? (
            <text key={`n-${c.id}`} className="goal-axis" x={pct(i, n)} y={height + 14} textAnchor="middle">
              <title>{c.title}</title>
              {i + 1}
            </text>
          ) : null
        )}
      </svg>
      {points.length === 0 && <p className="hint goal-track-empty">No steps in a chapter yet.</p>}
    </div>
  )
}

/** Width of one chapter column in the book-wide timeline, in pixels: wide for short books, 28 for long ones. */
export const timelineCol = (chapters: number) => Math.max(28, Math.min(64, Math.floor(960 / Math.max(chapters, 1))))

/** One goal as a single row of the timeline: a bar from its first to its last step, with each step marked. */
export function GoalTimelineRow({ goal, chapterIds, col }: { goal: CharacterGoal; chapterIds: string[]; col: number }) {
  const { points } = goalTrack(goal, chapterIds)
  const h = 30
  const x = (i: number) => i * col + col / 2
  const first = points[0]
  const last = points[points.length - 1]
  return (
    <svg width={chapterIds.length * col} height={h} className="timeline-svg" aria-hidden="true">
      {first && last && <line className={`timeline-span ${goal.status}`} x1={x(first.chapterIndex)} x2={x(last.chapterIndex)} y1={h / 2} y2={h / 2} />}
      {points.map((p) => (
        <g key={p.step.id} transform={`translate(${x(p.chapterIndex)} ${h / 2})`}>
          <title>{`${KIND_LABEL[p.step.kind]}: ${p.step.text}`}</title>
          <StepMarker kind={p.step.kind} size={6} />
        </g>
      ))}
      {last && goal.status !== 'active' && (
        <g transform={`translate(${x(last.chapterIndex) + 15} ${h / 2}) scale(0.8)`}>
          <EndMarker status={goal.status} />
        </g>
      )}
    </svg>
  )
}
