import { useEffect, useRef, useState } from 'react'
import { useEditorState, type Editor } from '@tiptap/react'
import { findNext, getSearch, replaceAll, replaceCurrent, setSearchTerm } from '../editor/search'
import { Icon } from './Icons'

interface Props {
  editor: Editor
  mode: 'find' | 'replace'
  onMode(mode: 'find' | 'replace'): void
  onClose(): void
}

export function FindBar({ editor, mode, onMode, onClose }: Props) {
  const [term, setTerm] = useState(() => {
    const { from, to, empty } = editor.state.selection
    return empty ? '' : editor.state.doc.textBetween(from, to, ' ').slice(0, 100)
  })
  const [replacement, setReplacement] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const counts = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const s = getSearch(e.state)
      return { total: s.matches.length, current: s.matches.length ? s.current + 1 : 0 }
    }
  })

  useEffect(() => {
    input.current?.focus()
    input.current?.select()
  }, [mode])

  useEffect(() => {
    setSearchTerm(editor.view, term, caseSensitive)
    setNote(null)
  }, [editor, term, caseSensitive])

  const close = () => {
    setSearchTerm(editor.view, '', false)
    onClose()
    editor.commands.focus()
  }

  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation()
    if (e.key === 'Escape') close()
    else if (e.key === 'Enter') findNext(editor.view, e.shiftKey ? -1 : 1)
  }

  return (
    <div className="findbar" onKeyDown={onKey}>
      <input ref={input} placeholder="Find" value={term} onChange={(e) => setTerm(e.target.value)} />
      <span className="find-count">{term ? `${counts.current} of ${counts.total}` : ''}</span>
      <button className={`tool ${caseSensitive ? 'active' : ''}`} title="Match case" onClick={() => setCaseSensitive((c) => !c)}>
        Aa
      </button>
      <button className="tool" title="Previous (Shift+Enter)" onClick={() => findNext(editor.view, -1)}>
        ↑
      </button>
      <button className="tool" title="Next (Enter)" onClick={() => findNext(editor.view, 1)}>
        ↓
      </button>
      {mode === 'replace' ? (
        <>
          <input
            placeholder="Replace with"
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                e.stopPropagation()
                replaceCurrent(editor.view, replacement)
              }
            }}
          />
          <button onClick={() => replaceCurrent(editor.view, replacement)} disabled={!counts.total}>
            Replace
          </button>
          <button
            onClick={() => setNote(`Replaced ${replaceAll(editor.view, replacement)}`)}
            disabled={!counts.total}
          >
            Replace all
          </button>
        </>
      ) : (
        <button className="link" onClick={() => onMode('replace')}>
          Replace…
        </button>
      )}
      {note && <span className="find-count">{note}</span>}
      <span className="toolbar-spacer" />
      <button className="icon" title="Close (Esc)" onClick={close}>
        <Icon.close />
      </button>
    </div>
  )
}
