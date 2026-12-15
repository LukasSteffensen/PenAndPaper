// The AI reader page: read chapters on demand and review (or undo) everything the AI filled in.
import { useState } from 'react'
import type { AiChange, AiRun, CharacterGoal } from '../../shared/types'
import { chaptersNeedingRead, estimateCost, estimateLabel, readChapters, useAi } from '../ai/runner'
import { formatUsd } from '../../shared/pricing'
import { undoRun } from '../ai/apply'
import { useEntities } from '../entities'
import { useApp } from '../store'
import { Icon } from './Icons'

const FIELD_LABEL: Record<string, string> = {
  created: 'Added',
  generalInfo: 'General information',
  equipment: 'Currently equipped with',
  location: 'Location',
  currentGoal: 'Current goal',
  goalProgress: 'Goal progress',
  goals: 'Goals',
  aliases: 'Also known as',
  role: 'Role',
  content: 'Description',
  description: 'Description',
  tags: 'Tags',
  category: 'Category',
  summary: 'Chapter summary',
  beats: 'Beats marked as written'
}

const KIND_LABEL: Record<AiChange['kind'], string> = {
  characters: 'Character',
  lore: 'Lore',
  places: 'Place',
  plan: 'Plan',
  chapter: 'Chapter',
  'ai-history': ''
}

const show = (v: unknown): string => {
  if (Array.isArray(v)) {
    if (v.length && typeof v[0] === 'object' && 'steps' in v[0]) {
      return (v as CharacterGoal[]).map((g) => `${g.title} (${g.steps.length} steps, ${g.status.replace('-', ' ')})`).join(', ')
    }
    if (v.length && typeof v[0] === 'object') return `${v.filter((b) => (b as { status?: string }).status === 'written').length} written`
    return v.join(', ') || '(none)'
  }
  if (v === null || v === undefined || v === '') return '(empty)'
  return String(v)
}

export function AiModule() {
  const { settings, project, activeChapterId, setSettingsOpen } = useApp()
  const status = useAi((s) => s.status)
  const history = useEntities((s) => s['ai-history'])
  const runs = [...history].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  if (!project) return null
  const chapters = project.meta.chapters
  const active = chapters.find((c) => c.id === activeChapterId)
  const provider = settings.ai.provider
  const busy = status.state === 'reading'
  const needing = chaptersNeedingRead()

  const confirmRead = (ids: string[], what: string) => {
    const { requests } = estimateCost(ids)
    const label = estimateLabel(ids)
    const cost = label === null ? 'Runs on your PC, no cost.' : `Estimated cost: ${label} (rough guess).`
    if (confirm(`Read ${requests} ${what} chapter${requests === 1 ? '' : 's'} in order?\n\nOne AI request per chapter. ${cost}`))
      readChapters(ids)
  }

  return (
    <div className="overview">
      <header className="overview-head">
        <div>
          <h1>AI reader</h1>
          <p className="muted ai-rule">
            The AI only reads your chapters to fill in characters, lore, places, the plan and chapter summaries. It never
            writes, rewrites or comments on your text.
          </p>
          <span className="ai-guarantee">
            <Icon.shield /> Your manuscript is read-only to the AI
          </span>
        </div>
      </header>

      {provider === 'off' ? (
        <div className="ai-card">
          <div className="ai-card-head">
            <span className="empty-icon">
              <Icon.ai />
            </span>
            <h2 className="section-title">The AI reader is off</h2>
          </div>
          <p className="muted">Pick Claude or a local Ollama model in Settings to turn it on.</p>
          <button className="primary" onClick={() => setSettingsOpen(true)}>
            Open settings
          </button>
        </div>
      ) : (
        <div className="ai-card">
          <div className="ai-card-head">
            <span className="empty-icon">
              <Icon.ai />
            </span>
            <h2 className="section-title">{provider === 'claude' ? 'Claude' : 'Ollama on this PC'}</h2>
          </div>
          <p className="muted">
            Using {provider === 'claude' ? `Claude (${settings.ai.claudeModel})` : `Ollama (${settings.ai.ollamaModel})`}.{' '}
            {settings.ai.autoMode === 'session'
              ? `Chapters you changed by ${settings.ai.minChangedWords}+ words are read at the end of each writing session.`
              : 'Chapters are only read when you press a "Read with AI" button.'}
            {provider === 'claude' && ' Chapter text is sent to Anthropic when it is read.'}
          </p>
          <div className="row-gap">
            <button className="primary" disabled={busy || !active} onClick={() => active && readChapters([active.id])}>
              Read {active ? `“${active.title}”` : 'current chapter'} now
            </button>
            <button disabled={busy || needing.length === 0} onClick={() => confirmRead(needing, 'changed or unread')}>
              Read changed chapters ({needing.length})
            </button>
            <button
              className="ghost"
              disabled={busy || chapters.length === 0}
              onClick={() => confirmRead(chapters.map((c) => c.id), 'all')}
            >
              Re-read everything
            </button>
          </div>
          <CostEstimates activeId={active?.id} needing={needing} all={chapters.map((c) => c.id)} />
          <AiStatusLine />
        </div>
      )}

      <h2 className="section-title">History</h2>
      {runs.some((r) => r.costUsd !== undefined) && (
        <p className="muted">Total cost of the reads below: {formatUsd(runs.reduce((n, r) => n + (r.costUsd ?? 0), 0))}.</p>
      )}
      {runs.length === 0 ? (
        <p className="muted">Nothing yet. Each time the AI reads a chapter, its updates show up here and can be undone.</p>
      ) : (
        <div className="ai-runs">
          {runs.map((r) => (
            <RunCard key={r.id} run={r} />
          ))}
        </div>
      )}
    </div>
  )
}

function CostEstimates({ activeId, needing, all }: { activeId?: string; needing: string[]; all: string[] }) {
  const sessionCost = useAi((s) => s.sessionCostUsd)
  const provider = useApp((s) => s.settings.ai.provider)
  if (provider !== 'claude') return <p className="hint">Runs on your PC with Ollama, so reading costs nothing.</p>
  const parts = [
    activeId && `this chapter ${estimateLabel([activeId])}`,
    needing.length > 0 && `changed chapters ${estimateLabel(needing)}`,
    all.length > 0 && `everything ${estimateLabel(all)}`
  ].filter(Boolean)
  return (
    <p className="hint cost-estimates">
      {parts.length > 0 && <>Estimated cost (rough guess): {parts.join(' · ')}.</>}
      {sessionCost > 0 && <> Spent since opening the app: {formatUsd(sessionCost)}.</>}
    </p>
  )
}

export function AiStatusLine() {
  const status = useAi((s) => s.status)
  if (status.state === 'idle') return null
  if (status.state === 'reading')
    return (
      <p className="ai-status reading">
        Reading “{status.chapterTitle}”…{status.queued ? ` (${status.queued} more queued)` : ''}
      </p>
    )
  if (status.state === 'error')
    return (
      <p className="ai-status error">
        {status.chapterTitle ? `Couldn't read “${status.chapterTitle}”: ` : ''}
        {status.message}
      </p>
    )
  return (
    <p className="ai-status">
      Read “{status.run.chapterTitle}”: {status.run.changes.length ? `${status.run.changes.length} updates` : 'nothing new'}.
      {status.run.costUsd !== undefined && ` Cost: ${formatUsd(status.run.costUsd)}.`}
    </p>
  )
}

function RunCard({ run }: { run: AiRun }) {
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const when = new Date(run.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <article className={`ai-run ${run.undone ? 'undone' : ''}`}>
      <header className="row-between">
        <button className="link run-toggle" onClick={() => setOpen((o) => !o)}>
          {open ? '▾' : '▸'} <strong>{run.chapterTitle}</strong>
          <span className="muted">
            {' '}
            · {when} · {run.changes.length} {run.changes.length === 1 ? 'update' : 'updates'}
            {run.costUsd !== undefined ? ` · ${formatUsd(run.costUsd)}` : ''}
            {run.undone ? ' · undone' : ''}
          </span>
        </button>
        {!run.undone && run.changes.length > 0 && (
          <button
            onClick={async () => {
              const skipped = await undoRun(run)
              setNote(skipped ? `Undone. ${skipped} field(s) you edited since were kept.` : 'Undone.')
            }}
          >
            Undo
          </button>
        )}
      </header>
      {note && <p className="hint">{note}</p>}
      {open && (
        <ul className="ai-changes">
          {run.changes.map((c, i) => (
            <li key={i}>
              <span className="change-kind">{KIND_LABEL[c.kind]}</span> <strong>{c.label}</strong>
              {c.field !== 'created' && <> · {FIELD_LABEL[c.field] ?? c.field}: </>}
              {c.field === 'created' ? ' (new)' : <span className="change-after">{show(c.after)}</span>}
            </li>
          ))}
        </ul>
      )}
    </article>
  )
}
