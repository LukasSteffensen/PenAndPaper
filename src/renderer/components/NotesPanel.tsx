import { useMemo } from 'react'
import type { ChapterMeta } from '../../shared/types'
import { countMentions, firstName } from '../../shared/mentions'
import { useEntities } from '../entities'
import { useApp } from '../store'
import { STATUS_LABEL } from './ChapterList'
import { Icon } from './Icons'

export function NotesPanel({ chapter, text, onClose }: { chapter: ChapterMeta; text: string; onClose(): void }) {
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
      <ChapterCharacters text={text} />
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

/** Characters named in this chapter (by name, alias or first name), most mentioned first. Updates as you write. */
function ChapterCharacters({ text }: { text: string }) {
  const characters = useEntities((s) => s.characters)
  const openCharacter = useApp((s) => s.openCharacter)
  const found = useMemo(
    () =>
      characters
        .map((c) => ({ c, n: countMentions(text, [c.name, ...c.aliases, firstName(c.name)]) }))
        .filter((x) => x.n > 0)
        .sort((a, b) => b.n - a.n || a.c.name.localeCompare(b.c.name)),
    [characters, text]
  )
  return (
    <div className="field chapter-characters">
      <span className="field-head">Characters in this chapter</span>
      {found.length === 0 ? (
        <p className="hint">{characters.length ? 'None of your characters are named yet.' : 'Add characters on the Characters page.'}</p>
      ) : (
        <ul>
          {found.map(({ c, n }) => (
            <li key={c.id}>
              <button className="chapter-character" onClick={() => openCharacter(c.id)} title={`Open ${c.name}`}>
                <span className="cc-name">
                  {c.name}
                  {c.role && <span className="cc-role"> · {c.role}</span>}
                </span>
                <span className="cc-count" title="Times named in this chapter">
                  {n}
                </span>
                {c.currentGoal && <span className="cc-goal">{c.currentGoal}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
