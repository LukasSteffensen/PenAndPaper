// A small wiki of the world: places, factions, history, magic and so on.
import { useEffect, useMemo, useState } from 'react'
import { LORE_CATEGORIES, type LoreCategory, type LoreEntry } from '../../shared/types'
import { newLoreEntry, useEntities } from '../entities'
import { ChipList, SourceTag } from './CharactersModule'
import { Icon } from './Icons'
import { useApp } from '../store'

export function LoreModule() {
  const lore = useEntities((s) => s.lore)
  const { add } = useEntities.getState()
  const focusId = useApp((s) => s.focusLoreId)
  const [selectedId, setSelectedId] = useState<string | null>(focusId ?? lore[0]?.id ?? null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<LoreCategory | 'All'>('All')

  // Opened from the command palette: show that entry.
  useEffect(() => {
    if (!focusId) return
    setSelectedId(focusId)
    setQuery('')
    setCategory('All')
    useApp.setState({ focusLoreId: null })
  }, [focusId])

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const match = (e: LoreEntry) =>
      (category === 'All' || e.category === category) &&
      (!q || [e.title, e.content, ...e.tags].some((t) => t.toLowerCase().includes(q)))
    return LORE_CATEGORIES.map((cat) => ({
      cat,
      items: lore.filter((e) => e.category === cat && match(e)).sort((a, b) => a.title.localeCompare(b.title))
    })).filter((g) => g.items.length)
  }, [lore, query, category])

  const selected = lore.find((e) => e.id === selectedId) ?? null
  const create = () => {
    const e = newLoreEntry(category === 'All' ? 'Other' : category)
    add('lore', e)
    setSelectedId(e.id)
  }

  return (
    <div className="split-module">
      <aside className="sidebar">
        <header className="sidebar-head">
          <h1 className="book-title">Lore</h1>
          <p className="book-author">{lore.length} entries</p>
          <input
            className="sidebar-search"
            placeholder="Search titles, text, tags…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            className="sidebar-search"
            value={category}
            onChange={(e) => setCategory(e.target.value as LoreCategory | 'All')}
          >
            <option value="All">All categories</option>
            {LORE_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </header>
        <div className="sidebar-section-title">
          <span>Entries</span>
          <button className="icon" title="Add entry" onClick={create}>
            <Icon.plus />
          </button>
        </div>
        <div className="chapter-list">
          {groups.map((g) => (
            <div key={g.cat}>
              <div className="group-label">{g.cat}</div>
              {g.items.map((e) => (
                <div
                  key={e.id}
                  className={`chapter-row ${e.id === selectedId ? 'active' : ''}`}
                  onClick={() => setSelectedId(e.id)}
                >
                  <span className="chapter-title">{e.title || 'Untitled'}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
        {lore.length === 0 && (
          <button className="add-first" onClick={create}>
            Add your first entry
          </button>
        )}
      </aside>
      {selected ? (
        <LoreSheet key={selected.id} entry={selected} onDeleted={() => setSelectedId(null)} />
      ) : (
        <div className="empty-editor">
          <span className="empty-icon">
            <Icon.lore />
          </span>
          <h2>{lore.length ? 'Pick an entry' : 'Your world’s wiki'}</h2>
          <p>
            {lore.length
              ? 'Choose an entry on the left, or add a new one.'
              : 'Places, factions, history, magic: everything worth remembering about your world.'}
          </p>
        </div>
      )}
    </div>
  )
}

function LoreSheet({ entry: e, onDeleted }: { entry: LoreEntry; onDeleted(): void }) {
  const { update, remove } = useEntities.getState()
  const set = (patch: Partial<LoreEntry>) => update('lore', e.id, patch)
  const [tag, setTag] = useState('')

  return (
    <div className="sheet-scroll">
      <div className="sheet">
        <header className="sheet-head">
          <input
            className="sheet-title"
            value={e.title}
            placeholder="Title"
            autoFocus={e.title === 'New entry'}
            onFocus={(ev) => e.title === 'New entry' && ev.target.select()}
            onChange={(ev) => set({ title: ev.target.value })}
          />
          <select value={e.category} onChange={(ev) => set({ category: ev.target.value as LoreCategory })}>
            {LORE_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <button
            className="icon"
            title="Delete entry"
            onClick={async () => {
              if (!confirm(`Delete "${e.title}"? The file is moved to lore/.trash.`)) return
              await remove('lore', e.id)
              onDeleted()
            }}
          >
            <Icon.trash />
          </button>
        </header>
        <div className="field">
          <span className="field-head">
            Tags <SourceTag source={e.fieldSources.tags} />
          </span>
          <ChipList
            items={e.tags}
            value={tag}
            onValue={setTag}
            onAdd={(v) => set({ tags: [...e.tags, v] })}
            onRemove={(i) => set({ tags: e.tags.filter((_, j) => j !== i) })}
            placeholder="Add a tag, press Enter"
          />
        </div>
        <label className="field">
          <span className="field-head">
            Description <SourceTag source={e.fieldSources.content} />
          </span>
          <textarea
            className="lore-content"
            rows={18}
            value={e.content}
            placeholder="Everything worth knowing…"
            onChange={(ev) => set({ content: ev.target.value })}
          />
        </label>
      </div>
    </div>
  )
}
