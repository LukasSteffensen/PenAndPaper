// "Read with AI" for one chapter, with its state: never read, changed since the last read, or up to date.
import { chapterAiState, estimateLabel, readChapters, useAi } from '../ai/runner'
import { useApp } from '../store'
import { Icon } from './Icons'

const TITLES = {
  never: 'Not read by the AI yet. Click to read this chapter with AI.',
  changed: 'Changed since the last AI read. Click to read it again.',
  current: 'AI notes are up to date with this chapter. Click to read it again anyway.'
}

export function AiChapterButton({ chapterId, variant }: { chapterId: string; variant: 'tool' | 'row' | 'link' }) {
  const chapter = useApp((s) => s.project?.meta.chapters.find((c) => c.id === chapterId))
  const providerOn = useApp((s) => s.settings.ai.provider !== 'off')
  const status = useAi((s) => s.status)
  const queued = useAi((s) => s.queue.includes(chapterId))
  if (!chapter || !providerOn) return null
  const state = chapterAiState(chapter, true) as keyof typeof TITLES
  const reading = (status.state === 'reading' && status.chapterId === chapterId) || queued
  useApp((s) => s.settings.ai.claudeModel) // re-render when the model (and so the price) changes
  const cost = estimateLabel([chapterId])
  const title = reading
    ? 'The AI is reading this chapter…'
    : `${TITLES[state]}${cost ? `\nEstimated cost: ${cost}.` : ''}`
  const onClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!reading) readChapters([chapterId])
  }

  if (variant === 'row')
    return (
      <button className={`ai-dot ${reading ? 'reading' : state}`} title={title} onClick={onClick}>
        <Icon.ai />
      </button>
    )
  if (variant === 'link')
    return (
      <button className={`link ai-link ${state}`} title={title} onClick={onClick} disabled={reading}>
        {reading ? 'AI reading…' : state === 'current' ? 'AI up to date' : state === 'changed' ? 'Changed: read with AI' : 'Read with AI'}
        {!reading && state !== 'current' && cost && <span className="ai-link-cost"> ({cost.replace('about ', '~')})</span>}
      </button>
    )
  return (
    <button
      className={`tool ai-tool ${reading ? 'reading' : state}`}
      title={title}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      <Icon.ai /> <span className="ai-tool-label">{reading ? 'Reading…' : 'Read with AI'}</span>
      {!reading && cost && <span className="ai-tool-cost">{cost.replace('about ', '~')}</span>}
    </button>
  )
}
