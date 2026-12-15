import { useEffect, useMemo, useRef, useState } from 'react'
import { AiChapterButton } from './AiChapterButton'
import { chapterAiState } from '../ai/runner'
import type { ChapterStatus } from '../../shared/types'
import { totalWords, useApp } from '../store'
import { fmt, STATUS_LABEL } from './ChapterList'
import { Icon } from './Icons'

const STATUSES = Object.keys(STATUS_LABEL) as ChapterStatus[]
const PAGE = 60
type Filter = 'all' | ChapterStatus | 'ai-changed'

export function OverviewModule() {
  const { project, selectChapter, updateChapter, addChapter, moveChapter } = useApp()
  const [dragFrom, setDragFrom] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [visible, setVisible] = useState(PAGE)
  const sentinel = useRef<HTMLDivElement>(null)
  const chapters = project?.meta.chapters
  const aiOn = useApp((s) => s.settings.ai.provider !== 'off')

  const shown = useMemo(() => {
    if (!chapters) return []
    const q = query.trim().toLowerCase()
    return chapters
      .map((c, index) => ({ c, index }))
      .filter(({ c }) =>
        filter === 'all' ? true : filter === 'ai-changed' ? chapterAiState(c, true) !== 'current' : c.status === filter
      )
      .filter(({ c }) => !q || c.title.toLowerCase().includes(q) || c.summary.toLowerCase().includes(q))
  }, [chapters, filter, query])

  // Render cards in pages as you scroll, so books with hundreds of chapters stay fast.
  useEffect(() => setVisible(PAGE), [filter, query])
  useEffect(() => {
    const el = sentinel.current
    if (!el) return
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setVisible((v) => v + PAGE)
    })
    io.observe(el)
    return () => io.disconnect()
  }, [shown.length, visible])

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
            <button
              key={s}
              className={`status-pill ${filter === s ? 'active' : ''}`}
              aria-pressed={filter === s}
              title={filter === s ? 'Show all chapters' : `Show only ${STATUS_LABEL[s].toLowerCase()} chapters`}
              onClick={() => setFilter(filter === s ? 'all' : s)}
            >
              <span className={`status-dot ${s}`} /> {STATUS_LABEL[s]} <strong>{n}</strong>
            </button>
          ))}
        </div>
      </header>
      <div className="overview-filters">
        <input type="search" placeholder="Search titles and summaries…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
          <option value="all">All chapters</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
          {aiOn && <option value="ai-changed">Changed since last AI read</option>}
        </select>
        {shown.length !== meta.chapters.length && (
          <span className="muted">
            Showing {shown.length} of {meta.chapters.length}
          </span>
        )}
      </div>
      <div className="card-grid">
        {shown.slice(0, visible).map(({ c, index: i }) => (
          <article
            key={c.id}
            className={`chapter-card status-${c.status} ${dragFrom === c.id ? 'dragging' : ''}`}
            draggable
            onDragStart={() => setDragFrom(c.id)}
            onDragEnd={() => setDragFrom(null)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              const from = meta.chapters.findIndex((x) => x.id === dragFrom)
              if (from !== -1 && from !== i) moveChapter(from, i)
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
              <span className="card-words">{fmt(c.wordCount)} words</span>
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
              <AiChapterButton chapterId={c.id} variant="link" />
              <button className="link" onClick={() => selectChapter(c.id)}>
                Write <Icon.arrowRight />
              </button>
            </footer>
          </article>
        ))}
        {visible >= shown.length && filter === 'all' && !query && (
          <button className="chapter-card add-card" onClick={() => addChapter()}>
            <Icon.plus /> Add chapter
          </button>
        )}
      </div>
      {visible < shown.length && <div ref={sentinel} className="load-more muted">Loading more chapters…</div>}
    </div>
  )
}
