import { useEditorState, type Editor } from '@tiptap/react'
import { api } from '../api'
import { useApp } from '../store'
import { Icon } from './Icons'
import { AiChapterButton } from './AiChapterButton'

interface Props {
  editor: Editor
  chapterId: string
  onFind(): void
  notesOpen: boolean
  onToggleNotes(): void
}

const Btn = ({
  active,
  disabled,
  title,
  onClick,
  children
}: {
  active?: boolean
  disabled?: boolean
  title: string
  onClick(): void
  children: React.ReactNode
}) => (
  <button
    className={`tool ${active ? 'active' : ''}`}
    title={title}
    disabled={disabled}
    onMouseDown={(e) => e.preventDefault()}
    onClick={onClick}
  >
    {children}
  </button>
)

export function Toolbar({ editor, chapterId, onFind, notesOpen, onToggleNotes }: Props) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      quote: e.isActive('blockquote'),
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      block: e.isActive('heading', { level: 1 })
        ? 'h1'
        : e.isActive('heading', { level: 2 })
          ? 'h2'
          : e.isActive('heading', { level: 3 })
            ? 'h3'
            : 'p',
      align: (['center', 'right', 'justify'] as const).find((a) => e.isActive({ textAlign: a })) ?? 'left',
      canUndo: e.can().undo(),
      canRedo: e.can().redo()
    })
  })
  const chain = () => editor.chain().focus()
  const setFocusMode = useApp((st) => st.setFocusMode)

  return (
    <div className="toolbar" role="toolbar">
      <Btn title="Undo (Ctrl+Z)" disabled={!s.canUndo} onClick={() => chain().undo().run()}>
        <Icon.undo />
      </Btn>
      <Btn title="Redo (Ctrl+Y)" disabled={!s.canRedo} onClick={() => chain().redo().run()}>
        <Icon.redo />
      </Btn>
      <span className="sep" />
      <select
        className="block-select"
        value={s.block}
        title="Paragraph style"
        onChange={(e) => {
          const v = e.target.value
          if (v === 'p') chain().setParagraph().run()
          else chain().setHeading({ level: Number(v.slice(1)) as 1 | 2 | 3 }).run()
        }}
      >
        <option value="p">Body text</option>
        <option value="h1">Heading 1</option>
        <option value="h2">Heading 2</option>
        <option value="h3">Heading 3</option>
      </select>
      <span className="sep" />
      <Btn title="Bold (Ctrl+B)" active={s.bold} onClick={() => chain().toggleBold().run()}>
        <Icon.bold />
      </Btn>
      <Btn title="Italic (Ctrl+I)" active={s.italic} onClick={() => chain().toggleItalic().run()}>
        <Icon.italic />
      </Btn>
      <Btn title="Underline (Ctrl+U)" active={s.underline} onClick={() => chain().toggleUnderline().run()}>
        <Icon.underline />
      </Btn>
      <Btn title="Strikethrough (Ctrl+Shift+S)" active={s.strike} onClick={() => chain().toggleStrike().run()}>
        <Icon.strike />
      </Btn>
      <span className="sep" />
      <Btn title="Quote" active={s.quote} onClick={() => chain().toggleBlockquote().run()}>
        <Icon.quote />
      </Btn>
      <Btn title="Bulleted list" active={s.bullet} onClick={() => chain().toggleBulletList().run()}>
        <Icon.bullets />
      </Btn>
      <Btn title="Numbered list" active={s.ordered} onClick={() => chain().toggleOrderedList().run()}>
        <Icon.numbered />
      </Btn>
      <Btn title="Scene break" onClick={() => chain().setHorizontalRule().run()}>
        <Icon.sceneBreak />
      </Btn>
      <span className="sep" />
      {(['left', 'center', 'right', 'justify'] as const).map((a) => (
        <Btn key={a} title={`Align ${a}`} active={s.align === a} onClick={() => chain().setTextAlign(a).run()}>
          <AlignIcon align={a} />
        </Btn>
      ))}
      <span className="toolbar-spacer" />
      <AiChapterButton chapterId={chapterId} variant="tool" />
      <Btn title="Find and replace (Ctrl+F)" onClick={onFind}>
        <Icon.search />
      </Btn>
      <Btn title="Chapter summary and notes" active={notesOpen} onClick={onToggleNotes}>
        <Icon.notes />
      </Btn>
      <Btn
        title="Focus mode (F11, Esc to leave)"
        onClick={() => {
          setFocusMode(true)
          api().app.toggleFullscreen()
        }}
      >
        <Icon.focus />
      </Btn>
    </div>
  )
}

function AlignIcon({ align }: { align: 'left' | 'center' | 'right' | 'justify' }) {
  const lines: Record<typeof align, [number, number][]> = {
    left: [[4, 20], [4, 14], [4, 18], [4, 12]],
    center: [[4, 20], [7, 17], [5, 19], [8, 16]],
    right: [[4, 20], [10, 20], [6, 20], [12, 20]],
    justify: [[4, 20], [4, 20], [4, 20], [4, 20]]
  }
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
      {lines[align].map(([x1, x2], i) => (
        <line key={i} x1={x1} x2={x2} y1={6 + i * 4} y2={6 + i * 4} />
      ))}
    </svg>
  )
}
