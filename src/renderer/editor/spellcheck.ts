// ProseMirror plugin that underlines misspelled words using the Hunspell worker.
import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { spellClient } from './spell-client'
import { collectWords } from './textblocks'

export const spellcheckKey = new PluginKey<DecorationSet>('spellcheck')

export interface SpellDecorationSpec {
  kind: 'spell'
  word: string
}

export const Spellcheck = Extension.create({
  name: 'spellcheck',

  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: spellcheckKey,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, old) {
            const next = tr.getMeta(spellcheckKey) as DecorationSet | undefined
            if (next) return next
            return tr.docChanged ? old.map(tr.mapping, tr.doc) : old
          }
        },
        props: {
          decorations: (state) => spellcheckKey.getState(state)
        },
        view(view) {
          let timer: ReturnType<typeof setTimeout> | undefined
          let destroyed = false

          const run = async () => {
            if (destroyed) return
            if (!spellClient.enabled || !spellClient.ready) {
              view.dispatch(view.state.tr.setMeta(spellcheckKey, DecorationSet.empty).setMeta('addToHistory', false))
              return
            }
            await spellClient.check(collectWords(view.state.doc).map((w) => w.word))
            if (destroyed) return
            const { doc, selection } = view.state
            const decorations: Decoration[] = []
            for (const w of collectWords(doc)) {
              if (spellClient.peek(w.word) !== false) continue
              // Don't flag the word that is still being typed.
              if (selection.empty && view.hasFocus() && selection.head === w.to) continue
              const spec: SpellDecorationSpec = { kind: 'spell', word: w.word }
              decorations.push(Decoration.inline(w.from, w.to, { class: 'spell-error' }, spec))
            }
            view.dispatch(
              view.state.tr.setMeta(spellcheckKey, DecorationSet.create(doc, decorations)).setMeta('addToHistory', false)
            )
          }

          const schedule = (delay: number) => {
            clearTimeout(timer)
            timer = setTimeout(run, delay)
          }
          const unsubscribe = spellClient.subscribe(() => schedule(0))
          schedule(0)

          return {
            update(v, prev) {
              if (!v.state.doc.eq(prev.doc)) schedule(350)
              else if (!v.state.selection.eq(prev.selection)) schedule(600)
            },
            destroy() {
              destroyed = true
              clearTimeout(timer)
              unsubscribe()
            }
          }
        }
      })
    ]
  }
})
