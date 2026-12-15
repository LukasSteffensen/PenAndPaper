import { useEffect, useState } from 'react'
import { grammarClient, type GrammarStatus } from '../editor/grammar'
import { spellClient } from '../editor/spell-client'
import { useApp } from '../store'
import { useAi } from '../ai/runner'
import { formatUsd } from '../../shared/pricing'
import { fmt } from './ChapterList'
import { LANGUAGES } from './SettingsDialog'
import type { Pagination } from './PageBreaks'

export function StatusBar({
  chapterWords,
  selectedWords,
  chapterId,
  pages
}: {
  chapterWords: number
  selectedWords: number
  chapterId: string
  /** Page count in book layout, or null when page breaks are hidden. */
  pages: Pagination | null
}) {
  const meta = useApp((s) => s.project!.meta)
  const sessionStart = useApp((s) => s.sessionStartWords)
  const saveState = useApp((s) => s.saveState)
  const spellOn = useApp((s) => s.settings.spellcheck)
  const aiOn = useApp((s) => s.settings.ai.provider !== 'off')
  const setModule = useApp((s) => s.setModule)
  const setSettingsOpen = useApp((s) => s.setSettingsOpen)
  const ai = useAi((s) => s.status)
  const [spellReady, setSpellReady] = useState(spellClient.ready)
  const [grammar, setGrammar] = useState<GrammarStatus>(grammarClient.status)
  useEffect(() => spellClient.subscribe(() => setSpellReady(spellClient.ready)), [])
  useEffect(() => grammarClient.onStatus(setGrammar), [])

  // Use the live count for the open chapter, saved counts for the rest.
  const book = meta.chapters.reduce((n, c) => n + (c.id === chapterId ? chapterWords : c.wordCount), 0)
  const session = book - sessionStart
  const lang = LANGUAGES.find((l) => l.id === meta.language)?.label ?? meta.language

  return (
    <footer className="statusbar">
      <span>
        {selectedWords > 0 ? `${fmt(selectedWords)} of ` : ''}
        {fmt(chapterWords)} words in chapter
      </span>
      <span>{fmt(book)} in book</span>
      <span title="Words added since you opened this book">
        {session >= 0 ? '+' : ''}
        {fmt(session)} this session
      </span>
      {pages && (
        <button
          className="page-count"
          onClick={() => setSettingsOpen(true, 'page')}
          title={
            (pages.charsPerPage ? `About ${fmt(pages.charsPerPage)} characters per page with this layout. ` : '') +
            'Click to change the page size, margins and text size.'
          }
        >
          Page {fmt(pages.current)} of {fmt(pages.pages)}
        </button>
      )}
      <span className="toolbar-spacer" />
      <span title="Spelling dictionary">{spellOn ? (spellReady ? lang : `Loading ${lang}…`) : 'Spelling off'}</span>
      {grammar.state !== 'off' && (
        <span className={grammar.state === 'error' ? 'error' : ''} title={grammar.state === 'error' ? grammar.message : ''}>
          {grammar.state === 'checking'
            ? 'Checking grammar…'
            : grammar.state === 'ok'
              ? `${grammar.issues} grammar/style notes`
              : 'Grammar server unreachable'}
        </span>
      )}
      {aiOn && (
        <button className={`ai-chip ${ai.state}`} onClick={() => setModule('ai')} title="Open the AI reader">
          {ai.state === 'reading'
            ? 'AI reading…'
            : ai.state === 'error'
              ? 'AI reader: problem'
              : ai.state === 'done'
                ? `AI: ${ai.run.changes.length} updates${ai.run.costUsd !== undefined ? ` · ${formatUsd(ai.run.costUsd)}` : ''}`
                : 'AI reader on'}
        </button>
      )}
      <span className={`save-label ${saveState}`}>
        {saveState === 'saved' ? 'Saved' : saveState === 'error' ? 'Save failed!' : 'Saving…'}
      </span>
    </footer>
  )
}
