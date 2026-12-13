import type { ChapterMeta } from '../../shared/types'
import { useApp } from '../store'
import { STATUS_LABEL } from './ChapterList'
import { Icon } from './Icons'

export function NotesPanel({ chapter, onClose }: { chapter: ChapterMeta; onClose(): void }) {
  const updateChapter = useApp((s) => s.updateChapter)
  return (
    <aside className="notes-panel">
      <header>
        <h3>Chapter details</h3>
        <button className="icon" onClick={onClose} title="Close">
          <Icon.close />
        </button>
      </header>
      <label className="field">
        <span>Status</span>
        <select
          value={chapter.status}
          onChange={(e) => updateChapter(chapter.id, { status: e.target.value as ChapterMeta['status'] })}
        >
          {Object.entries(STATUS_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span className="field-head">
          Summary {chapter.summarySource?.by === 'ai' && <span className="source-tag ai">Filled by AI</span>}
        </span>
        <textarea
          rows={7}
          placeholder="What happens in this chapter?"
          value={chapter.summary}
          onChange={(e) => updateChapter(chapter.id, { summary: e.target.value, summarySource: undefined })}
        />
      </label>
      <label className="field grow">
        <span>Notes</span>
        <textarea
          placeholder="Research, reminders, ideas…"
          value={chapter.notes}
          onChange={(e) => updateChapter(chapter.id, { notes: e.target.value })}
        />
      </label>
    </aside>
  )
}
