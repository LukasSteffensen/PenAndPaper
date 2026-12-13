import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Editor } from '@tiptap/react'
import type { GrammarMatch } from '../../shared/types'
import { grammarClient } from '../editor/grammar'
import { spellClient } from '../editor/spell-client'

export interface MenuState {
  x: number
  y: number
  hasSelection: boolean
  target:
    | { kind: 'spell'; from: number; to: number; word: string }
    | { kind: 'grammar'; from: number; to: number; match: GrammarMatch }
    | null
}

interface Props {
  state: MenuState
  editor: Editor
  onClose(): void
  onAddWord(word: string): void
}

export function ContextMenu({ state, editor, onClose, onAddWord }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: state.x, top: state.y })
  const [suggestions, setSuggestions] = useState<string[] | null>(null)
  const target = state.target

  useEffect(() => {
    if (target?.kind === 'spell') spellClient.suggest(target.word).then(setSuggestions)
  }, [target])

  useEffect(() => {
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== 'Escape') return
      if (e.type === 'mousedown' && ref.current?.contains(e.target as Node)) return
      onClose()
    }
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', close)
    window.addEventListener('blur', close)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', close)
      window.removeEventListener('blur', close)
      window.removeEventListener('resize', close)
    }
  }, [onClose])

  // Keep the menu on screen.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setPos({
      left: Math.min(state.x, window.innerWidth - r.width - 8),
      top: Math.min(state.y, window.innerHeight - r.height - 8)
    })
  }, [state.x, state.y, suggestions])

  const act = (fn: () => void) => () => {
    fn()
    onClose()
  }
  const replace = (from: number, to: number, text: string) =>
    editor.chain().focus().insertContentAt({ from, to }, text).run()

  return (
    <div
      className="context-menu"
      ref={ref}
      style={pos}
      onContextMenu={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
    >
      {target?.kind === 'spell' && (
        <>
          <div className="menu-label">Spelling: “{target.word}”</div>
          {suggestions === null && <div className="menu-hint">Finding suggestions…</div>}
          {suggestions?.length === 0 && <div className="menu-hint">No suggestions</div>}
          {suggestions?.map((s) => (
            <button key={s} className="menu-item strong" onClick={act(() => replace(target.from, target.to, s))}>
              {s}
            </button>
          ))}
          <button className="menu-item" onClick={act(() => onAddWord(target.word))}>
            Add to book dictionary
          </button>
          <button className="menu-item" onClick={act(() => spellClient.ignore(target.word))}>
            Ignore for now
          </button>
          <hr />
        </>
      )}
      {target?.kind === 'grammar' && (
        <>
          <div className="menu-message">{target.match.message}</div>
          {target.match.replacements.map((s) => (
            <button key={s} className="menu-item strong" onClick={act(() => replace(target.from, target.to, s))}>
              {s || '(remove)'}
            </button>
          ))}
          <button className="menu-item" onClick={act(() => grammarClient.ignoreRule(target.match.ruleId))}>
            Ignore this rule
          </button>
          <hr />
        </>
      )}
      <button className="menu-item" disabled={!state.hasSelection} onClick={act(() => document.execCommand('cut'))}>
        Cut
      </button>
      <button className="menu-item" disabled={!state.hasSelection} onClick={act(() => document.execCommand('copy'))}>
        Copy
      </button>
      <button
        className="menu-item"
        onClick={act(async () => {
          const text = await navigator.clipboard.readText()
          if (text) editor.chain().focus().insertContent(text).run()
        })}
      >
        Paste
      </button>
      <button className="menu-item" onClick={act(() => editor.chain().focus().selectAll().run())}>
        Select all
      </button>
    </div>
  )
}
