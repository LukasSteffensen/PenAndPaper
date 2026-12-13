import { useEffect, useState } from 'react'
import { api } from '../api'
import { MODULES } from '../modules/registry'
import { useApp } from '../store'
import { ExportDialog } from './ExportDialog'
import { Icon } from './Icons'
import { ErrorBoundary } from './ErrorBoundary'

export function Workspace() {
  const { module, setModule, focusMode, setFocusMode, closeProject, setSettingsOpen, project, saveState, saveError } =
    useApp()
  const [exportOpen, setExportOpen] = useState(false)
  const active = MODULES.find((m) => m.id === module) ?? MODULES[0]
  const Active = active.component

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F11' || (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'f')) {
        e.preventDefault()
        const next = !useApp.getState().focusMode
        setFocusMode(next)
        api().app.toggleFullscreen()
      } else if (e.key === 'Escape' && useApp.getState().focusMode) {
        setFocusMode(false)
        api().app.toggleFullscreen()
      } else if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault()
        useApp.getState().flushAll()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setFocusMode])

  return (
    <div className={`workspace ${focusMode ? 'focus-mode' : ''}`}>
      {!focusMode && (
        <nav className="rail">
          <div className="rail-title" title={project?.meta.title}>
            {project?.meta.title.slice(0, 1).toUpperCase()}
          </div>
          {MODULES.map((m) => (
            <button
              key={m.id}
              className={`rail-btn ${m.id === module ? 'active' : ''} ${m.comingSoon ? 'soon' : ''}`}
              title={m.comingSoon ? `${m.label} (coming soon)` : m.label}
              onClick={() => setModule(m.id)}
            >
              <m.icon />
            </button>
          ))}
          <div className="rail-spacer" />
          <button className="rail-btn" title="Export book" onClick={() => setExportOpen(true)}>
            <Icon.export />
          </button>
          <button className="rail-btn" title="Settings" onClick={() => setSettingsOpen(true)}>
            <Icon.settings />
          </button>
          <button className="rail-btn" title="Close book" onClick={() => closeProject()}>
            <Icon.home />
          </button>
          <div
            className={`save-dot ${saveState}`}
            title={saveState === 'error' ? `Save failed: ${saveError}` : saveState === 'saved' ? 'All changes saved' : 'Saving…'}
          />
        </nav>
      )}
      <main className="module">
        <ErrorBoundary key={module} area={active.label} backLabel="Back to the manuscript" onBack={() => setModule('manuscript')}>
          <Active />
        </ErrorBoundary>
      </main>
      {exportOpen && <ExportDialog onClose={() => setExportOpen(false)} />}
    </div>
  )
}
