// The Ctrl+K command palette: one search box to jump to any section, chapter, character, lore entry or place,
// or to run a common action (new chapter, theme, focus mode, export, settings).
import { useEffect, useMemo, useRef, useState, type FC } from 'react'
import type { Theme } from '../../shared/types'
import { api } from '../api'
import { MODULES } from '../modules/registry'
import { newCharacter, newLoreEntry, useEntities } from '../entities'
import { useApp } from '../store'
import { matchesAllWords } from '../lib/search'
import { Icon } from './Icons'

interface Item {
  id: string
  group: string
  label: string
  sub?: string
  icon: FC
  run(): void
}

const THEME_ORDER: Theme[] = ['light', 'sepia', 'dark']
const PER_GROUP = 6

export function CommandPalette({ onClose, onExport }: { onClose(): void; onExport(): void }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const chapterList = useApp((s) => s.project?.meta.chapters)
  const characters = useEntities((s) => s.characters)
  const lore = useEntities((s) => s.lore)
  const places = useEntities((s) => s.places)

  const items = useMemo<Item[]>(() => {
    const app = useApp.getState()
    const ents = useEntities.getState()
    const actions: Item[] = [
      {
        id: 'new-chapter',
        group: 'Actions',
        label: 'New chapter',
        icon: Icon.plus,
        run: () => void app.selectChapter(app.addChapter(app.activeChapterId ?? undefined))
      },
      {
        id: 'new-character',
        group: 'Actions',
        label: 'New character',
        icon: Icon.characters,
        run: () => {
          const c = newCharacter()
          ents.add('characters', c)
          app.openCharacter(c.id)
        }
      },
      {
        id: 'new-lore',
        group: 'Actions',
        label: 'New lore entry',
        icon: Icon.lore,
        run: () => {
          const e = newLoreEntry()
          ents.add('lore', e)
          app.openLore(e.id)
        }
      },
      {
        id: 'theme',
        group: 'Actions',
        label: 'Switch theme',
        sub: `Now: ${app.settings.theme}`,
        icon: Icon.moon,
        run: () => {
          const next = THEME_ORDER[(THEME_ORDER.indexOf(app.settings.theme) + 1) % THEME_ORDER.length]!
          app.updateSettings({ theme: next })
        }
      },
      {
        id: 'focus',
        group: 'Actions',
        label: 'Focus mode',
        sub: 'F11',
        icon: Icon.focus,
        run: () => {
          app.setModule('manuscript')
          app.setFocusMode(true)
          api().app.toggleFullscreen()
        }
      },
      { id: 'export', group: 'Actions', label: 'Export book', icon: Icon.export, run: onExport },
      { id: 'settings', group: 'Actions', label: 'Open settings', sub: 'Ctrl+,', icon: Icon.settings, run: () => app.setSettingsOpen(true) },
      { id: 'close', group: 'Actions', label: 'Close book', icon: Icon.home, run: () => void app.closeProject() }
    ]
    return [
      ...MODULES.map((m, i) => ({
        id: `module-${m.id}`,
        group: 'Go to',
        label: m.label,
        sub: `Ctrl+${i + 1}`,
        icon: m.icon,
        run: () => app.setModule(m.id)
      })),
      ...(chapterList ?? []).map((c, i) => ({
        id: `chapter-${c.id}`,
        group: 'Chapters',
        label: `${i + 1}. ${c.title || 'Untitled chapter'}`,
        sub: c.summary,
        icon: Icon.manuscript,
        run: () => void app.selectChapter(c.id)
      })),
      ...characters.map((c) => ({
        id: `character-${c.id}`,
        group: 'Characters',
        label: c.name || 'Unnamed character',
        sub: [c.role, ...c.aliases].filter(Boolean).join(' · '),
        icon: Icon.characters,
        run: () => app.openCharacter(c.id)
      })),
      ...lore.map((e) => ({
        id: `lore-${e.id}`,
        group: 'Lore',
        label: e.title || 'Untitled',
        sub: e.category,
        icon: Icon.lore,
        run: () => app.openLore(e.id)
      })),
      ...places.map((p) => ({
        id: `place-${p.id}`,
        group: 'Places',
        label: p.name || 'Unnamed place',
        icon: Icon.pin,
        run: () => app.openPlace(p.id)
      })),
      ...actions
    ]
  }, [chapterList, characters, lore, places, onExport])

  const shown = useMemo(() => {
    const q = query.trim()
    if (!q) return items.filter((i) => i.group === 'Go to' || i.group === 'Actions')
    const hits = items.filter((i) => matchesAllWords(q, `${i.label} ${i.sub ?? ''} ${i.group}`))
    // Keep groups together and short; titles that start with the query go first.
    const starts = (i: Item) => (i.label.toLowerCase().replace(/^\d+\. /, '').startsWith(q.toLowerCase()) ? 0 : 1)
    const byGroup = new Map<string, Item[]>()
    for (const h of hits) byGroup.set(h.group, [...(byGroup.get(h.group) ?? []), h])
    return [...byGroup.values()].flatMap((g) => [...g].sort((a, b) => starts(a) - starts(b)).slice(0, PER_GROUP))
  }, [items, query])

  useEffect(() => setActive(0), [query])
  useEffect(() => {
    list.current?.querySelector('.palette-item.active')?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const run = (item: Item | undefined) => {
    if (!item) return
    onClose()
    item.run()
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => Math.min(shown.length - 1, a + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(0, a - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      run(shown[active])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
  }

  return (
    <div className="modal-backdrop palette-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-label="Search and commands" onKeyDown={onKey}>
        <div className="palette-input">
          <Icon.search />
          <input
            autoFocus
            placeholder="Search chapters, characters, lore, places or actions…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search"
          />
          <kbd>Esc</kbd>
        </div>
        <div className="palette-list" ref={list} role="listbox">
          {shown.length === 0 && <p className="palette-empty">Nothing matches “{query.trim()}”.</p>}
          {shown.map((item, i) => (
            <div key={item.id}>
              {(i === 0 || shown[i - 1]!.group !== item.group) && <div className="palette-group">{item.group}</div>}
              <button
                role="option"
                aria-selected={i === active}
                className={`palette-item ${i === active ? 'active' : ''}`}
                onMouseMove={() => i !== active && setActive(i)}
                onClick={() => run(item)}
              >
                <item.icon />
                <span className="pi-label">{item.label}</span>
                {item.sub && <span className="pi-sub">{item.sub}</span>}
              </button>
            </div>
          ))}
        </div>
        <div className="palette-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> to move
          </span>
          <span>
            <kbd>Enter</kbd> to open
          </span>
          <span>
            <kbd>Ctrl</kbd>
            <kbd>K</kbd> to open this anywhere
          </span>
        </div>
      </div>
    </div>
  )
}
