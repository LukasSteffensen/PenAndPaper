import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import TextAlign from '@tiptap/extension-text-align'
import Typography from '@tiptap/extension-typography'
import { Placeholder } from '@tiptap/extensions'
import type { EditorView } from '@tiptap/pm/view'
import type { DocJSON, SpellLanguage } from '../../shared/types'
import { api } from '../api'
import { useApp } from '../store'
import { countWords, docToText } from '../lib/text'
import { hashText } from '../../shared/hash'
import { noteChapterSaved } from '../ai/runner'
import { Spellcheck, spellcheckKey, type SpellDecorationSpec } from '../editor/spellcheck'
import { Grammar, grammarKey, type GrammarDecorationSpec } from '../editor/grammar'
import { Search } from '../editor/search'
import { spellClient } from '../editor/spell-client'
import { Toolbar } from './Toolbar'
import { FindBar } from './FindBar'
import { StatusBar } from './StatusBar'
import { ContextMenu, type MenuState } from './ContextMenu'
import { NotesPanel } from './NotesPanel'
import { PageBreakMarks, usePagination } from './PageBreaks'
import { pageMetrics } from '../lib/pages'
import { fontStack } from '../../shared/fonts'

const EMPTY_DOC: DocJSON = { type: 'doc', content: [{ type: 'paragraph' }] }
const SAVE_DELAY = 800

const QUOTES: Record<SpellLanguage, [string, string, string, string]> = {
  'en-US': ['“', '”', '‘', '’'],
  'en-GB': ['“', '”', '‘', '’'],
  'de-DE': ['„', '“', '‚', '‘'],
  'da-DK': ['»', '«', '›', '‹']
}

export const docWords = (editor: Editor) => {
  const { doc } = editor.state
  return countWords(doc.textBetween(0, doc.content.size, '\n\n', ' '))
}

/** Loads a chapter from disk, then mounts the editor. Keyed by chapter id, so each chapter gets a fresh undo history. */
export function ChapterEditor({ chapterId }: { chapterId: string }) {
  const projectPath = useApp((s) => s.project?.path)
  const [doc, setDoc] = useState<DocJSON | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!projectPath) return
    let cancelled = false
    api()
      .chapter.read(projectPath, chapterId)
      .then((file) => !cancelled && setDoc(file?.doc ?? EMPTY_DOC))
      .catch((err) => !cancelled && setError((err as Error).message))
    return () => {
      cancelled = true
    }
  }, [projectPath, chapterId])

  if (error) return <div className="editor-error">Could not open this chapter: {error}</div>
  if (!doc || !projectPath) return <div className="editor-loading" />
  return <LoadedEditor chapterId={chapterId} projectPath={projectPath} initial={doc} />
}

function LoadedEditor({ chapterId, projectPath, initial }: { chapterId: string; projectPath: string; initial: DocJSON }) {
  const settings = useApp((s) => s.settings)
  const language = useApp((s) => s.project!.meta.language)
  const chapter = useApp((s) => s.project!.meta.chapters.find((c) => c.id === chapterId))
  const { updateChapter, registerFlush, setSaveState, updateMeta } = useApp.getState()

  const [findOpen, setFindOpen] = useState<false | 'find' | 'replace'>(false)
  const [notesOpen, setNotesOpen] = useState(false)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [words, setWords] = useState(chapter?.wordCount ?? 0)
  const [selectedWords, setSelectedWords] = useState(0)
  const [text, setText] = useState(() => docToText(initial))

  const dirty = useRef(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const editorRef = useRef<Editor | null>(null)
  const bodyRef = useRef<HTMLDivElement>(null)

  const save = useCallback(async () => {
    clearTimeout(saveTimer.current)
    const editor = editorRef.current
    if (!editor || !dirty.current) return
    dirty.current = false
    const doc = editor.getJSON() as DocJSON
    const wordCount = docWords(editor)
    try {
      setSaveState('saving')
      await api().chapter.write(projectPath, { id: chapterId, doc })
      const current = useApp.getState().project?.meta.chapters.find((c) => c.id === chapterId)
      const plain = docToText(doc)
      setText(plain)
      const textHash = hashText(plain)
      if (current && (current.wordCount !== wordCount || current.textHash !== textHash))
        updateChapter(chapterId, { wordCount, textHash })
      else setSaveState('saved')
      noteChapterSaved(chapterId, textHash)
    } catch (err) {
      dirty.current = true
      setSaveState('error', (err as Error).message)
    }
  }, [chapterId, projectPath, setSaveState, updateChapter])

  const quotes = QUOTES[language]
  const extensions = useMemo(
    () => [
      StarterKit.configure({ link: false, heading: { levels: [1, 2, 3] } }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Typography.configure({
        openDoubleQuote: quotes[0],
        closeDoubleQuote: quotes[1],
        openSingleQuote: quotes[2],
        closeSingleQuote: quotes[3]
      }),
      Placeholder.configure({ placeholder: 'Start writing…' }),
      Spellcheck,
      Grammar,
      Search
    ],
    // Quotes are fixed for the editor's lifetime; changing language remounts via key in ManuscriptModule.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )

  const openContextMenu = useCallback((view: EditorView, event: MouseEvent) => {
    const hit = view.posAtCoords({ left: event.clientX, top: event.clientY })
    let target: MenuState['target'] = null
    if (hit) {
      const pos = hit.pos
      const near = (from: number, to: number) => from <= pos && pos <= to
      const spell = spellcheckKey
        .getState(view.state)
        ?.find(pos, pos)
        .find((d) => near(d.from, d.to))
      const grammar = grammarKey
        .getState(view.state)
        ?.find(pos, pos)
        .find((d) => near(d.from, d.to))
      if (spell) target = { kind: 'spell', from: spell.from, to: spell.to, word: (spell.spec as SpellDecorationSpec).word }
      else if (grammar)
        target = { kind: 'grammar', from: grammar.from, to: grammar.to, match: (grammar.spec as GrammarDecorationSpec).match }
    }
    setMenu({ x: event.clientX, y: event.clientY, target, hasSelection: !view.state.selection.empty })
  }, [])

  const editor = useEditor({
    extensions,
    content: initial,
    autofocus: 'start',
    editorProps: {
      attributes: { spellcheck: 'false', class: 'manuscript-text' },
      handleDOMEvents: {
        contextmenu: (view, event) => {
          event.preventDefault()
          openContextMenu(view, event)
          return true
        }
      }
    },
    onUpdate: ({ editor }) => {
      dirty.current = true
      setSaveState('unsaved')
      clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(save, SAVE_DELAY)
      setWords(docWords(editor))
    },
    onSelectionUpdate: ({ editor }) => {
      const { from, to, empty } = editor.state.selection
      setSelectedWords(empty ? 0 : countWords(editor.state.doc.textBetween(from, to, ' ', ' ')))
    }
  })

  useEffect(() => {
    editorRef.current = editor
  }, [editor])

  // Flush on chapter switch, app close and unmount.
  useEffect(() => {
    const unregister = registerFlush(save)
    return () => {
      unregister()
      save()
    }
  }, [registerFlush, save])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey) return
      const k = e.key.toLowerCase()
      if (k === 'f' && !e.shiftKey) {
        e.preventDefault()
        setFindOpen('find')
      } else if (k === 'h') {
        e.preventDefault()
        setFindOpen('replace')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const addToDictionary = (word: string) => {
    updateMeta((m) => (m.customWords.includes(word) ? m : { ...m, customWords: [...m.customWords, word].sort() }))
    spellClient.addWords([word])
  }

  const layout = settings.page
  const bookMode = layout.mode === 'book'
  const metrics = pageMetrics(layout)
  const pagination = usePagination(editor, bodyRef, bookMode && layout.showPageBreaks, metrics.contentHeight)

  const style = bookMode
    ? ({
        '--editor-font-size': `${metrics.fontSize}px`,
        '--editor-line-height': String(metrics.lineSpacing),
        '--page-width': `${metrics.width}px`,
        '--page-top': `${metrics.top}px`,
        '--page-bottom': `${metrics.bottom}px`,
        '--page-left': `${metrics.left}px`,
        '--page-right': `${metrics.right}px`
      } as React.CSSProperties)
    : ({
        '--editor-font-size': `${settings.editorFontSize}px`,
        '--editor-width': `${settings.editorWidth}px`
      } as React.CSSProperties)
  // An imported font (e.g. Literata) goes first; the serif stack (Bookerly first) is the fallback.
  if (settings.editorFont === 'imported' && settings.importedFont)
    (style as Record<string, string>)['--editor-family'] = fontStack(settings.importedFont)
  const pageClass = bookMode
    ? `page book-page para-${layout.paragraphs === 'spaced' ? 'spaced' : 'indent'}${layout.justify ? ' justify' : ''}`
    : 'page'

  if (!editor) return null
  return (
    <div className="editor-shell">
      <div className="editor-main">
        <Toolbar
          editor={editor}
          chapterId={chapterId}
          onFind={() => setFindOpen('find')}
          notesOpen={notesOpen}
          onToggleNotes={() => setNotesOpen((o) => !o)}
        />
        {findOpen && <FindBar editor={editor} mode={findOpen} onMode={setFindOpen} onClose={() => setFindOpen(false)} />}
        <div className={`page-scroll font-${settings.editorFont}`} style={style}>
          <div className={pageClass} lang={language}>
            <div
              className="page-body"
              ref={bodyRef}
              style={bookMode && layout.showPageBreaks ? { minHeight: pagination.minHeight } : undefined}
              onMouseDown={(e) => {
                // Clicking the empty part of the last page puts the cursor at the end of the text.
                if (e.target === e.currentTarget) {
                  e.preventDefault()
                  editor.commands.focus('end')
                }
              }}
            >
              <input
                className="chapter-heading"
                value={chapter?.title ?? ''}
                placeholder="Chapter title"
                onChange={(e) => updateChapter(chapterId, { title: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === 'ArrowDown') {
                    e.preventDefault()
                    editor.commands.focus('start')
                  }
                }}
              />
              <EditorContent editor={editor} />
              {bookMode && layout.showPageBreaks && <PageBreakMarks breaks={pagination.breaks} />}
            </div>
          </div>
        </div>
        <StatusBar
          chapterWords={words}
          selectedWords={selectedWords}
          chapterId={chapterId}
          pages={bookMode && layout.showPageBreaks ? pagination : null}
        />
      </div>
      {notesOpen && chapter && <NotesPanel chapter={chapter} text={text} onClose={() => setNotesOpen(false)} />}
      {menu && <ContextMenu state={menu} editor={editor} onClose={() => setMenu(null)} onAddWord={addToDictionary} />}
    </div>
  )
}
