import { useState } from 'react'
import type { ChapterStatus } from '../../shared/types'
import { totalWords, useApp } from '../store'
import { fmt, STATUS_LABEL } from './ChapterList'
import { Icon } from './Icons'

const STATUSES = Object.keys(STATUS_LABEL) as ChapterStatus[]

export function OverviewModule() {
  const { project, selectChapter, updateChapter, addChapter, moveChapter } = useApp()
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  if (!project) return null
  const { meta } = project
  const words = totalWords(meta)
  const byStatus = STATUSES.map((s) => ({ s, n: meta.chapters.filter((c) => c.status === s).length }))
  const pct = meta.wordTarget ? Math.min(100, Math.round((words / meta.wordTarget) * 100)) : 0

  return (
    <div className="overview">
      <header className="overview-head">
        <div>
          <h1>{meta.title}</h1>
          <p className="muted">
            {meta.chapters.length} chapters · {fmt(words)} words
            {meta.wordTarget ? ` · ${pct}% of ${fmt(meta.wordTarget)}` : ''}
          </p>
        </div>
        <div className="status-summary">
          {byStatus.map(({ s, n }) => (
            <span key={s} className="status-pill">
              <span className={`status-dot ${s}`} /> {STATUS_LABEL[s]} {n}
            </span>
          ))}
        </div>
      </header>
      <div className="card-grid">
        {meta.chapters.map((c, i) => (
          <article
            key={c.id}
            className={`chapter-card ${dragFrom === i ? 'dragging' : ''}`}
            draggable
            onDragStart={() => setDragFrom(i)}
            onDragEnd={() => setDragFrom(null)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragFrom !== null && dragFrom !== i) moveChapter(dragFrom, i)
              setDragFrom(null)
            }}
          >
            <header>
              <span className="card-num">{i + 1}</span>
              <input
                className="card-title"
                value={c.title}
                onChange={(e) => updateChapter(c.id, { title: e.target.value })}
              />
            </header>
            <textarea
              className="card-summary"
              placeholder="Summary: what happens in this chapter…"
              value={c.summary}
              onChange={(e) => updateChapter(c.id, { summary: e.target.value, summarySource: undefined })}
            />
            <footer>
              <select
                className={`status-select ${c.status}`}
                value={c.status}
                onChange={(e) => updateChapter(c.id, { status: e.target.value as ChapterStatus })}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
              <span className="muted">{fmt(c.wordCount)} words</span>
              <button className="link" onClick={() => selectChapter(c.id)}>
                Write →
              </button>
            </footer>
          </article>
        ))}
        <button className="chapter-card add-card" onClick={() => addChapter()}>
          <Icon.plus /> Add chapter
        </button>
      </div>
    </div>
  )
}
