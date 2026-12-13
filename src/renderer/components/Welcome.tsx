import { useState } from 'react'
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
      <div className="welcome-card">
        <h1 className="brand">Pen and Paper</h1>
        <p className="tagline">Write your book. Keep your world in order.</p>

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
            <h2>Open a book</h2>
            <button onClick={openDialog} disabled={busy}>
              Browse…
            </button>
          </div>
          {settings.recentProjects.length > 0 && (
            <ul className="recent">
              {settings.recentProjects.map((r) => (
                <li key={r.path}>
                  <button className="link" onClick={() => openRecent(r.path)} disabled={busy}>
                    <strong>{r.title}</strong>
                    <span>{r.path}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {error && <p className="error">{error}</p>}

        <button className="ghost settings-link" onClick={() => setSettingsOpen(true)}>
          <Icon.settings /> Settings
        </button>
      </div>
    </div>
  )
}
