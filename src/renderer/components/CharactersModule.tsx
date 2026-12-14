import { useEffect, useMemo, useState } from 'react'
import type { Character, FieldSource } from '../../shared/types'
import { newCharacter, useEntities } from '../entities'
import { useApp } from '../store'
import { GoalsPanel } from './GoalsPanel'
import { GoalsTimeline } from './GoalsTimeline'
import { Icon } from './Icons'

export type SheetTab = 'profile' | 'goals'

export function CharactersModule() {
  const characters = useEntities((s) => s.characters)
  const { add } = useEntities.getState()
  const focusId = useApp((s) => s.focusCharacterId)
  const [selectedId, setSelectedId] = useState<string | null>(focusId ?? characters[0]?.id ?? null)
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<SheetTab>('profile')
  const [view, setView] = useState<'sheets' | 'timeline'>('sheets')

  // Opened from a link elsewhere (e.g. the editor sidebar): show that character.
  useEffect(() => {
    if (!focusId) return
    setSelectedId(focusId)
    setView('sheets')
    setQuery('')
    useApp.setState({ focusCharacterId: null })
  }, [focusId])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = [...characters].sort((a, b) => a.name.localeCompare(b.name))
    if (!q) return list
    return list.filter((c) => [c.name, ...c.aliases, c.role].some((t) => t.toLowerCase().includes(q)))
  }, [characters, query])

  const selected = characters.find((c) => c.id === selectedId) ?? null

  const create = () => {
    const c = newCharacter()
    add('characters', c)
    setSelectedId(c.id)
  }

  const viewSwitch = (
    <div className="view-switch" role="tablist" aria-label="Characters view">
      <button role="tab" aria-selected={view === 'sheets'} className={view === 'sheets' ? 'active' : ''} onClick={() => setView('sheets')}>
        Sheets
      </button>
      <button role="tab" aria-selected={view === 'timeline'} className={view === 'timeline' ? 'active' : ''} onClick={() => setView('timeline')}>
        Goals timeline
      </button>
    </div>
  )

  if (view === 'timeline') {
    return (
      <GoalsTimeline
        header={viewSwitch}
        onOpen={(id) => {
          setSelectedId(id)
          setTab('goals')
          setView('sheets')
        }}
      />
    )
  }

  return (
    <div className="split-module">
      <aside className="sidebar">
        <header className="sidebar-head">
          <h1 className="book-title">Characters</h1>
          <p className="book-author">{characters.length} in this book</p>
          {viewSwitch}
          <input
            className="sidebar-search"
            placeholder="Search names, aliases, roles…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </header>
        <div className="sidebar-section-title">
          <span>All characters</span>
          <button className="icon" title="Add character" onClick={create}>
            <Icon.plus />
          </button>
        </div>
        <ul className="chapter-list">
          {filtered.map((c) => (
            <li
              key={c.id}
              className={`chapter-row ${c.id === selectedId ? 'active' : ''}`}
              onClick={() => setSelectedId(c.id)}
            >
              <span className="avatar">{initials(c.name)}</span>
              <span className="chapter-title">
                {c.name || 'Unnamed'}
                {c.role && <span className="row-sub">{c.role}</span>}
              </span>
            </li>
          ))}
        </ul>
        {characters.length === 0 && (
          <button className="add-first" onClick={create}>
            Add your first character
          </button>
        )}
      </aside>
      {selected ? (
        <CharacterSheet key={selected.id} character={selected} tab={tab} onTab={setTab} onDeleted={() => setSelectedId(null)} />
      ) : (
        <div className="empty-editor">
          <p>Select a character, or add a new one.</p>
        </div>
      )}
    </div>
  )
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('') || '?'

export function SourceTag({ source }: { source?: FieldSource }) {
  const chapters = useApp((s) => s.project?.meta.chapters ?? [])
  if (!source || source.by !== 'ai') return null // only AI-filled fields are tagged
  const chapter = source.chapterId ? chapters.find((c) => c.id === source.chapterId) : undefined
  const when = new Date(source.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <span className={`source-tag ${source.by}`} title={when}>
      Filled by AI
      {chapter ? ` · from ${chapter.title}` : ''}
    </span>
  )
}

function CharacterSheet(props: { character: Character; tab: SheetTab; onTab(t: SheetTab): void; onDeleted(): void }) {
  const { character: c, tab, onTab, onDeleted } = props
  const { update, remove } = useEntities.getState()
  const places = useEntities((s) => s.places)
  const set = (patch: Partial<Character>) => update('characters', c.id, patch)
  const [newItem, setNewItem] = useState('')
  const [newAlias, setNewAlias] = useState('')

  const field = (key: 'role' | 'location', label: string, placeholder: string) => (
    <label className="field">
      <span className="field-head">
        {label} <SourceTag source={c.fieldSources[key]} />
      </span>
      <input
        value={c[key]}
        placeholder={placeholder}
        list={key === 'location' ? 'place-names' : undefined}
        onChange={(e) => set({ [key]: e.target.value })}
      />
    </label>
  )

  const area = (key: 'generalInfo' | 'currentGoal' | 'goalProgress' | 'notes', label: string, placeholder: string, rows: number) => (
    <label className="field">
      <span className="field-head">
        {label} <SourceTag source={c.fieldSources[key]} />
      </span>
      <textarea rows={rows} value={c[key]} placeholder={placeholder} onChange={(e) => set({ [key]: e.target.value })} />
    </label>
  )

  return (
    <div className="sheet-scroll">
      <div className="sheet">
        <header className="sheet-head">
          <span className="avatar large">{initials(c.name)}</span>
          <input
            className="sheet-title"
            value={c.name}
            placeholder="Name"
            autoFocus={c.name === 'New character'}
            onFocus={(e) => c.name === 'New character' && e.target.select()}
            onChange={(e) => set({ name: e.target.value })}
          />
          <button
            className="icon"
            title="Delete character"
            onClick={async () => {
              if (!confirm(`Delete ${c.name || 'this character'}? The file is moved to characters/.trash.`)) return
              await remove('characters', c.id)
              onDeleted()
            }}
          >
            <Icon.trash />
          </button>
        </header>

        <div className="sheet-tabs" role="tablist" aria-label="Character sheet">
          <button role="tab" aria-selected={tab === 'profile'} className={tab === 'profile' ? 'active' : ''} onClick={() => onTab('profile')}>
            Profile
          </button>
          <button role="tab" aria-selected={tab === 'goals'} className={tab === 'goals' ? 'active' : ''} onClick={() => onTab('goals')}>
            Goals{c.goals?.length ? <span className="tab-count" aria-hidden="true">{c.goals.length}</span> : null}
          </button>
        </div>

        {tab === 'goals' ? (
          <>
            {area('currentGoal', 'Current goal', 'What do they want right now?', 3)}
            {area('goalProgress', 'Goal progress in words', 'Steps taken, setbacks, goals reached or given up…', 3)}
            <GoalsPanel character={c} />
          </>
        ) : (
          <>
            <div className="field">
              <span className="field-head">
                Also known as <SourceTag source={c.fieldSources.aliases} />
              </span>
              <ChipList
                items={c.aliases}
                onRemove={(i) => set({ aliases: c.aliases.filter((_, j) => j !== i) })}
                value={newAlias}
                onValue={setNewAlias}
                onAdd={(v) => set({ aliases: [...c.aliases, v] })}
                placeholder="Add a nickname or title, press Enter"
              />
            </div>

            {field('role', 'Role', 'Protagonist, mentor, rival…')}
            {area('generalInfo', 'General information', 'Appearance, background, personality, relationships…', 6)}

            <div className="field">
              <span className="field-head">
                Currently equipped with <SourceTag source={c.fieldSources.equipment} />
              </span>
              <ChipList
                items={c.equipment}
                onRemove={(i) => set({ equipment: c.equipment.filter((_, j) => j !== i) })}
                value={newItem}
                onValue={setNewItem}
                onAdd={(v) => set({ equipment: [...c.equipment, v] })}
                placeholder="Add an item, press Enter"
              />
            </div>

            {field('location', 'Location', 'Where are they now?')}
            {area('notes', 'Notes', 'Anything else…', 4)}
          </>
        )}
        <datalist id="place-names">
          {places.map((p) => (
            <option key={p.id} value={p.name} />
          ))}
        </datalist>
      </div>
    </div>
  )
}

export function ChipList(props: {
  items: string[]
  onRemove(i: number): void
  value: string
  onValue(v: string): void
  onAdd(v: string): void
  placeholder: string
}) {
  return (
    <div className="chip-input">
      {props.items.map((item, i) => (
        <span className="chip" key={`${item}-${i}`}>
          {item}
          <button aria-label={`Remove ${item}`} onClick={() => props.onRemove(i)}>
            ×
          </button>
        </span>
      ))}
      <input
        value={props.value}
        placeholder={props.placeholder}
        onChange={(e) => props.onValue(e.target.value)}
        onKeyDown={(e) => {
          const v = props.value.trim()
          if (e.key === 'Enter' && v) {
            e.preventDefault()
            props.onAdd(v)
            props.onValue('')
          } else if (e.key === 'Backspace' && !props.value && props.items.length) {
            props.onRemove(props.items.length - 1)
          }
        }}
      />
    </div>
  )
}
