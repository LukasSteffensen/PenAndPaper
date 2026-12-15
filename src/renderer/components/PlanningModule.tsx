// Story outline: sections (e.g. acts) laid out as columns, each with an ordered list of beats.
import { useState } from 'react'
import type { BeatStatus, PlanBeat, PlanSection } from '../../shared/types'
import { newPlanSection, useEntities } from '../entities'
import { newId, useApp } from '../store'
import { Icon } from './Icons'

const BEAT_STATUS: Record<BeatStatus, string> = { planned: 'Planned', written: 'Written', cut: 'Cut' }

type DragInfo = { sectionId: string; beatId: string }

export function PlanningModule() {
  const plan = useEntities((s) => s.plan)
  const { add, update } = useEntities.getState()
  const [drag, setDrag] = useState<DragInfo | null>(null)
  const sections = [...plan].sort((a, b) => a.order - b.order)

  const addSection = () => {
    const order = sections.length ? sections[sections.length - 1].order + 1 : 0
    add('plan', newPlanSection(sections.length === 0 ? 'Act I' : `Act ${toRoman(sections.length + 1)}`, order))
  }

  const startTemplate = () =>
    ['Act I: Setup', 'Act II: Confrontation', 'Act III: Resolution'].forEach((t, i) => add('plan', newPlanSection(t, i)))

  /** Move a beat into `targetId` before `beforeBeatId` (or to the end). */
  const moveBeat = (targetId: string, beforeBeatId: string | null) => {
    if (!drag) return
    const from = plan.find((s) => s.id === drag.sectionId)
    const to = plan.find((s) => s.id === targetId)
    const beat = from?.beats.find((b) => b.id === drag.beatId)
    if (!from || !to || !beat || beat.id === beforeBeatId) return
    const fromBeats = from.beats.filter((b) => b.id !== beat.id)
    if (from.id !== to.id) update('plan', from.id, { beats: fromBeats })
    const base = from.id === to.id ? fromBeats : to.beats
    const idx = beforeBeatId ? base.findIndex((b) => b.id === beforeBeatId) : -1
    const beats = [...base]
    beats.splice(idx === -1 ? beats.length : idx, 0, beat)
    update('plan', to.id, { beats })
    setDrag(null)
  }

  return (
    <div className="planning">
      <header className="overview-head">
        <div>
          <h1>Plan</h1>
          <p className="muted">Outline the story in parts and beats. Link beats to the chapters where they happen.</p>
        </div>
        <button onClick={addSection}>
          <Icon.plus /> Add part
        </button>
      </header>
      {sections.length === 0 ? (
        <div className="plan-empty">
          <span className="empty-icon">
            <Icon.storyline />
          </span>
          <h2>Outline your story</h2>
          <p>Split the story into parts and beats, then link each beat to the chapter where it happens.</p>
          <button className="primary" onClick={startTemplate}>
            Start with three acts
          </button>
          <button onClick={addSection}>Start empty</button>
        </div>
      ) : (
        <div className="plan-columns">
          {sections.map((s, i) => (
            <SectionColumn
              key={s.id}
              section={s}
              index={i}
              count={sections.length}
              sections={sections}
              drag={drag}
              onDragBeat={setDrag}
              onDropBeat={moveBeat}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function SectionColumn(props: {
  section: PlanSection
  index: number
  count: number
  sections: PlanSection[]
  drag: DragInfo | null
  onDragBeat(d: DragInfo | null): void
  onDropBeat(sectionId: string, beforeBeatId: string | null): void
}) {
  const { section: s, sections, index } = props
  const { update, remove } = useEntities.getState()
  const setBeats = (beats: PlanBeat[]) => update('plan', s.id, { beats })

  const swap = (dir: -1 | 1) => {
    const other = sections[index + dir]
    if (!other) return
    update('plan', s.id, { order: other.order })
    update('plan', other.id, { order: s.order })
  }

  const addBeat = () =>
    setBeats([...s.beats, { id: newId(), title: '', description: '', status: 'planned', chapterIds: [] }])

  return (
    <section
      className="plan-column"
      onDragOver={(e) => props.drag && e.preventDefault()}
      onDrop={() => props.onDropBeat(s.id, null)}
    >
      <header>
        <input className="plan-title" value={s.title} onChange={(e) => update('plan', s.id, { title: e.target.value })} />
        <button className="icon" title="Move left" disabled={index === 0} onClick={() => swap(-1)}>
          ‹
        </button>
        <button className="icon" title="Move right" disabled={index === props.count - 1} onClick={() => swap(1)}>
          ›
        </button>
        <button
          className="icon"
          title="Delete part"
          onClick={() => confirm(`Delete "${s.title}" and its ${s.beats.length} beats?`) && remove('plan', s.id)}
        >
          <Icon.trash />
        </button>
      </header>
      <textarea
        className="plan-desc"
        rows={2}
        placeholder="What this part is about…"
        value={s.description}
        onChange={(e) => update('plan', s.id, { description: e.target.value })}
      />
      <div className="beats">
        {s.beats.map((b) => (
          <BeatCard
            key={b.id}
            beat={b}
            dragging={props.drag?.beatId === b.id}
            onChange={(patch) => setBeats(s.beats.map((x) => (x.id === b.id ? { ...x, ...patch } : x)))}
            onDelete={() => setBeats(s.beats.filter((x) => x.id !== b.id))}
            onDragStart={() => props.onDragBeat({ sectionId: s.id, beatId: b.id })}
            onDragEnd={() => props.onDragBeat(null)}
            onDropBefore={() => props.onDropBeat(s.id, b.id)}
          />
        ))}
      </div>
      <button className="add-beat" onClick={addBeat}>
        <Icon.plus /> Add beat
      </button>
    </section>
  )
}

function BeatCard(props: {
  beat: PlanBeat
  dragging: boolean
  onChange(patch: Partial<PlanBeat>): void
  onDelete(): void
  onDragStart(): void
  onDragEnd(): void
  onDropBefore(): void
}) {
  const { beat: b } = props
  const chapters = useApp((s) => s.project?.meta.chapters ?? [])
  const selectChapter = useApp((s) => s.selectChapter)
  const linked = chapters.filter((c) => b.chapterIds.includes(c.id))
  const unlinked = chapters.filter((c) => !b.chapterIds.includes(c.id))

  return (
    <article
      className={`beat ${b.status} ${props.dragging ? 'dragging' : ''}`}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.stopPropagation()
        props.onDropBefore()
      }}
    >
      <div className="beat-head">
        <span
          className="grip"
          draggable
          onDragStart={props.onDragStart}
          onDragEnd={props.onDragEnd}
          title="Drag to move"
        >
          <Icon.grip />
        </span>
        <input
          className="beat-title"
          placeholder="Beat title"
          value={b.title}
          autoFocus={!b.title}
          onChange={(e) => props.onChange({ title: e.target.value })}
        />
        <select
          className="beat-status"
          value={b.status}
          onChange={(e) => props.onChange({ status: e.target.value as BeatStatus })}
        >
          {Object.entries(BEAT_STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <button className="icon" title="Delete beat" onClick={props.onDelete}>
          <Icon.trash />
        </button>
      </div>
      <textarea
        rows={2}
        placeholder="What happens…"
        value={b.description}
        onChange={(e) => props.onChange({ description: e.target.value })}
      />
      <div className="beat-chapters">
        {linked.map((c) => (
          <span className="chip" key={c.id}>
            <button className="link chip-link" onClick={() => selectChapter(c.id)} title="Open chapter">
              {c.title}
            </button>
            <button
              aria-label={`Unlink ${c.title}`}
              onClick={() => props.onChange({ chapterIds: b.chapterIds.filter((id) => id !== c.id) })}
            >
              ×
            </button>
          </span>
        ))}
        {unlinked.length > 0 && (
          <select
            className="link-chapter"
            value=""
            onChange={(e) => e.target.value && props.onChange({ chapterIds: [...b.chapterIds, e.target.value] })}
          >
            <option value="">+ Link chapter</option>
            {unlinked.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        )}
      </div>
    </article>
  )
}

function toRoman(n: number): string {
  const map: [number, string][] = [
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I']
  ]
  let out = ''
  for (const [v, s] of map) while (n >= v) (out += s), (n -= v)
  return out
}
