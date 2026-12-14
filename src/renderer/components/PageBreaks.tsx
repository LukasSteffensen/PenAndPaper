// Measures where the printed pages of a chapter would end and draws a cut mark across the writing page there.
// It only reads the rendered layout; it never touches the document.
import { useEffect, useState, type RefObject } from 'react'
import type { Editor } from '@tiptap/react'
import { mergeLines, pageAt, paginate, type LineBox, type PageBreak } from '../lib/pages'

export interface Pagination {
  breaks: PageBreak[]
  /** Pages in this chapter. */
  pages: number
  /** The page the cursor is on. */
  current: number
  /** How tall the text area must be for the last page to show as a full page. */
  minHeight: number
  /** Average characters (with spaces) on a full page, measured from this chapter. 0 until a page is full. */
  charsPerPage: number
}

const EMPTY: Pagination = { breaks: [], pages: 1, current: 1, minHeight: 0, charsPerPage: 0 }
const TEXT_BLOCKS = 'p, h1, h2, h3, pre, hr'

/** Collects the line boxes of the chapter heading and the editor text, relative to `body`'s top. */
function measureLines(body: HTMLElement, editorDom: HTMLElement): LineBox[] {
  const origin = body.getBoundingClientRect().top
  const rects: LineBox[] = []
  const add = (r: DOMRect) => rects.push({ top: r.top - origin, bottom: r.bottom - origin })
  const heading = body.querySelector('.chapter-heading')
  if (heading) add(heading.getBoundingClientRect())
  const range = document.createRange()
  editorDom.querySelectorAll<HTMLElement>(TEXT_BLOCKS).forEach((el) => {
    let found = false
    if (el.tagName !== 'HR' && el.textContent) {
      range.selectNodeContents(el)
      for (const r of Array.from(range.getClientRects())) {
        if (r.height <= 0) continue
        add(r)
        found = true
      }
    }
    // Empty paragraphs and scene breaks still take up a line.
    if (!found) add(el.getBoundingClientRect())
  })
  return mergeLines(rects)
}

/** Recomputes page breaks when the text, the layout or the window size changes. */
export function usePagination(
  editor: Editor | null,
  bodyRef: RefObject<HTMLDivElement | null>,
  enabled: boolean,
  pageHeight: number
): Pagination {
  const [state, setState] = useState<Pagination>(EMPTY)

  useEffect(() => {
    const body = bodyRef.current
    if (!editor || !body || !enabled) {
      setState(EMPTY)
      return
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    let breaks: PageBreak[] = []

    const caretPage = () => {
      try {
        const coords = editor.view.coordsAtPos(editor.state.selection.head)
        return pageAt(breaks, coords.top - body.getBoundingClientRect().top)
      } catch {
        return 1
      }
    }

    const measure = () => {
      const lines = measureLines(body, editor.view.dom)
      breaks = paginate(lines, pageHeight)
      const lastStart = breaks.length ? breaks[breaks.length - 1].start : 0
      const lastBottom = lines.length ? lines[lines.length - 1].bottom : 0
      const fullPages = breaks.length + Math.min(1, (lastBottom - lastStart) / pageHeight)
      const chars = editor.state.doc.textContent.length
      setState({
        breaks,
        pages: breaks.length + 1,
        current: caretPage(),
        minHeight: lastStart + pageHeight,
        charsPerPage: fullPages >= 1 ? Math.round(chars / fullPages) : 0
      })
    }
    const schedule = () => {
      clearTimeout(timer)
      timer = setTimeout(() => requestAnimationFrame(measure), 150)
    }
    const onSelection = () => setState((s) => ({ ...s, current: caretPage() }))

    measure()
    // Fonts may still be loading on first paint; measure again once they're ready.
    document.fonts?.ready.then(schedule)
    editor.on('update', schedule)
    editor.on('selectionUpdate', onSelection)
    const observer = new ResizeObserver(schedule)
    observer.observe(editor.view.dom)
    observer.observe(body)
    return () => {
      clearTimeout(timer)
      editor.off('update', schedule)
      editor.off('selectionUpdate', onSelection)
      observer.disconnect()
    }
  }, [editor, bodyRef, enabled, pageHeight])

  return state
}

/** The cut marks, positioned inside the text area (`.page-body`), each labelled with the page that starts there. */
export function PageBreakMarks({ breaks }: { breaks: PageBreak[] }) {
  return (
    <>
      {breaks.map((b, i) => (
        <div key={i} className="page-break" style={{ top: b.mark }} aria-hidden="true">
          <span className="page-break-label">Page {i + 2}</span>
        </div>
      ))}
    </>
  )
}
