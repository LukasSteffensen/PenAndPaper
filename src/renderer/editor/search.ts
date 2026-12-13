// Find & replace for the chapter editor.
import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import type { Node as PMNode } from '@tiptap/pm/model'
import { collectTextBlocks } from './textblocks'

export interface SearchState {
  term: string
  caseSensitive: boolean
  matches: { from: number; to: number }[]
  current: number
}

export const searchKey = new PluginKey<SearchState>('search')

function findMatches(doc: PMNode, term: string, caseSensitive: boolean) {
  const matches: { from: number; to: number }[] = []
  if (!term) return matches
  const needle = caseSensitive ? term : term.toLowerCase()
  for (const block of collectTextBlocks(doc, '￼')) {
    const hay = caseSensitive ? block.text : block.text.toLowerCase()
    let i = hay.indexOf(needle)
    while (i !== -1) {
      matches.push({ from: block.start + i, to: block.start + i + needle.length })
      i = hay.indexOf(needle, i + Math.max(needle.length, 1))
    }
  }
  return matches
}

type SearchMeta = { term?: string; caseSensitive?: boolean; current?: number }

export const Search = Extension.create({
  name: 'search',
  addProseMirrorPlugins() {
    return [
      new Plugin<SearchState>({
        key: searchKey,
        state: {
          init: () => ({ term: '', caseSensitive: false, matches: [], current: 0 }),
          apply(tr, prev): SearchState {
            const meta = tr.getMeta(searchKey) as SearchMeta | undefined
            if (!meta && !tr.docChanged) return prev
            const term = meta?.term ?? prev.term
            const caseSensitive = meta?.caseSensitive ?? prev.caseSensitive
            const matches = findMatches(tr.doc, term, caseSensitive)
            let current = meta?.current ?? prev.current
            if (current >= matches.length) current = Math.max(0, matches.length - 1)
            return { term, caseSensitive, matches, current }
          }
        },
        props: {
          decorations(state) {
            const s = searchKey.getState(state)
            if (!s || !s.matches.length) return DecorationSet.empty
            return DecorationSet.create(
              state.doc,
              s.matches.map((m, i) =>
                Decoration.inline(m.from, m.to, { class: i === s.current ? 'search-match current' : 'search-match' })
              )
            )
          }
        }
      })
    ]
  }
})

export const getSearch = (state: EditorState) => searchKey.getState(state)!

function select(view: EditorView, tr: Transaction, index: number) {
  const s = getSearch(view.state)
  const m = s.matches[index]
  tr.setMeta(searchKey, { current: index })
  if (m) tr.setSelection(TextSelection.create(tr.doc, m.from, m.to)).scrollIntoView()
  view.dispatch(tr)
}

export function setSearchTerm(view: EditorView, term: string, caseSensitive: boolean) {
  const tr = view.state.tr.setMeta(searchKey, { term, caseSensitive, current: 0 })
  view.dispatch(tr)
  // Jump to the first match at or after the cursor.
  const s = getSearch(view.state)
  if (!s.matches.length) return
  const head = view.state.selection.from
  const idx = Math.max(0, s.matches.findIndex((m) => m.from >= head))
  select(view, view.state.tr, idx === -1 ? 0 : idx)
}

export function findNext(view: EditorView, dir: 1 | -1 = 1) {
  const s = getSearch(view.state)
  if (!s.matches.length) return
  select(view, view.state.tr, (s.current + dir + s.matches.length) % s.matches.length)
}

export function replaceCurrent(view: EditorView, replacement: string) {
  const s = getSearch(view.state)
  const m = s.matches[s.current]
  if (!m) return
  const tr = view.state.tr.insertText(replacement, m.from, m.to)
  view.dispatch(tr)
  const after = getSearch(view.state)
  if (after.matches.length) {
    const idx = after.matches.findIndex((x) => x.from >= m.from + replacement.length)
    select(view, view.state.tr, idx === -1 ? 0 : idx)
  }
}

export function replaceAll(view: EditorView, replacement: string): number {
  const s = getSearch(view.state)
  if (!s.matches.length) return 0
  const tr = view.state.tr
  for (let i = s.matches.length - 1; i >= 0; i--) tr.insertText(replacement, s.matches[i].from, s.matches[i].to)
  view.dispatch(tr)
  return s.matches.length
}
