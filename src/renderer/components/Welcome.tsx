import { useState, type FC } from 'react'
import { api } from '../api'
import { useApp } from '../store'
import { Icon } from './Icons'

export function Welcome() {
  const { settings, openProject, updateSettings, setSettingsOpen } = useApp()
  const [title, setTitle] = useState('')
  const [author, setAuthor] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const run = async (fn: () => Promise<void>) => {
    setError(null)
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      setError((err as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    } finally {
      setBusy(false)
    }
  }

  const create = () =>
    run(async () => {
      const p = await api().project.create(title || 'Untitled book', author)
      if (p) openProject(p)
    })

  const openDialog = () =>
    run(async () => {
      const p = await api().project.openDialog()
      if (p) openProject(p)
    })

  const openRecent = (path: string) =>
    run(async () => {
      try {
        openProject(await api().project.open(path))
      } catch (err) {
        updateSettings({ recentProjects: settings.recentProjects.filter((r) => r.path !== path) })
        throw new Error(`Could not open ${path}. It was removed from the list.`, { cause: err })
      }
    })

  return (
    <div className="welcome">
      <div className="welcome-shell">
        <section className="welcome-hero">
          <div className="brand-mark" aria-hidden="true">
            <Icon.pen />
          </div>
          <h1 className="brand">
            Pen <em>and</em> Paper
          </h1>
          <p className="tagline">Write your book. Keep your world in order. Everything stays on your PC, in plain files.</p>
          <ul className="welcome-features">
            {FEATURES.map(([I, title, text]) => (
              <li key={title}>
                <span>
                  <I />
                </span>
                <span>
                  <strong>{title}</strong> {text}
                </span>
              </li>
            ))}
          </ul>
          <button className="ghost settings-link" onClick={() => setSettingsOpen(true)}>
            <Icon.settings /> Settings
          </button>
        </section>

        <div className="welcome-card">
          <section>
            <h2>Start a new book</h2>
            <form
              className="new-book"
              onSubmit={(e) => {
                e.preventDefault()
                create()
              }}
            >
              <input placeholder="Book title" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
              <input placeholder="Author (optional)" value={author} onChange={(e) => setAuthor(e.target.value)} />
              <button className="primary" disabled={busy} type="submit">
                Create book…
              </button>
            </form>
            <p className="hint">You'll pick a folder. The book is saved there as plain files you can back up or put in git.</p>
          </section>

          <section>
            <div className="row-between">
              <h2>Your books</h2>
              <button className="sm" onClick={openDialog} disabled={busy}>
                Browse…
              </button>
            </div>
            {settings.recentProjects.length > 0 ? (
              <ul className="recent">
                {settings.recentProjects.map((r) => (
                  <li key={r.path}>
                    <button className="ghost" onClick={() => openRecent(r.path)} disabled={busy} title={r.path}>
                      <span className="recent-cover" aria-hidden="true">
                        {(r.title.trim()[0] ?? '?').toUpperCase()}
                      </span>
                      <span className="recent-text">
                        <strong>{r.title}</strong>
                        <span>{r.path}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="recent-empty">Books you open show up here.</p>
            )}
          </section>

          {error && <p className="error">{error}</p>}
        </div>
      </div>
    </div>
  )
}

const FEATURES: [FC, string, string][] = [
  [Icon.manuscript, 'Write', 'on real book pages, with spelling and grammar checks.'],
  [Icon.characters, 'Track', 'characters, their goals and where they are.'],
  [Icon.map, 'Build', 'your world: plan, lore and a map with pins.'],
  [Icon.ai, 'Let the AI read', 'and fill in your notes. It never touches your text.']
]
