import { useEffect, useState } from 'react'
import { api } from '../api'
import { MODULES } from '../modules/registry'
import { useApp } from '../store'
import { ExportDialog } from './ExportDialog'
import { Icon } from './Icons'
import { ErrorBoundary } from './ErrorBoundary'
import { CommandPalette } from './CommandPalette'

export function Workspace() {
  const { module, setModule, focusMode, setFocusMode, closeProject, setSettingsOpen, project, saveState, saveError } =
    useApp()
  const paletteOpen = useApp((s) => s.paletteOpen)
  const setPaletteOpen = useApp((s) => s.setPaletteOpen)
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
      } else if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        useApp.getState().setPaletteOpen(!useApp.getState().paletteOpen)
      } else if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key === ',') {
        e.preventDefault()
        useApp.getState().setSettingsOpen(true)
      } else if (e.ctrlKey && !e.shiftKey && !e.altKey && /^[1-9]$/.test(e.key)) {
        const target = MODULES[Number(e.key) - 1]
        if (target) {
          e.preventDefault()
          useApp.getState().setModule(target.id)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setFocusMode])

  return (
    <div className={`workspace ${focusMode ? 'focus-mode' : ''}`}>
      {!focusMode && (
        <nav className="rail" aria-label="Sections">
          <div className="rail-title" title={project?.meta.title}>
            {project?.meta.title.trim().slice(0, 1).toUpperCase() || '?'}
          </div>
          {MODULES.map((m, i) => (
            <button
              key={m.id}
              className={`rail-btn ${m.id === module ? 'active' : ''} ${m.comingSoon ? 'soon' : ''}`}
              aria-label={m.label}
              aria-current={m.id === module ? 'page' : undefined}
              data-tip={`${m.comingSoon ? `${m.label} (coming soon)` : m.label}   Ctrl+${i + 1}`}
              onClick={() => setModule(m.id)}
            >
              <m.icon />
            </button>
          ))}
          <div className="rail-sep" />
          <button className="rail-btn" aria-label="Search and commands" data-tip="Search and commands   Ctrl+K" onClick={() => setPaletteOpen(true)}>
            <Icon.search />
          </button>
          <div className="rail-spacer" />
          <button className="rail-btn" aria-label="Export book" data-tip="Export book" onClick={() => setExportOpen(true)}>
            <Icon.export />
          </button>
          <button className="rail-btn" aria-label="Settings" data-tip="Settings   Ctrl+," onClick={() => setSettingsOpen(true)}>
            <Icon.settings />
          </button>
          <button className="rail-btn" aria-label="Close book" data-tip="Close book" onClick={() => closeProject()}>
            <Icon.home />
          </button>
          <div
            className={`save-dot ${saveState}`}
            role="status"
            title={saveState === 'error' ? `Save failed: ${saveError}` : saveState === 'saved' ? 'All changes saved' : 'Saving…'}
          />
        </nav>
      )}
      <main className="module" key={module}>
        <ErrorBoundary key={module} area={active.label} backLabel="Back to the manuscript" onBack={() => setModule('manuscript')}>
          <Active />
        </ErrorBoundary>
      </main>
      {exportOpen && <ExportDialog onClose={() => setExportOpen(false)} />}
      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} onExport={() => setExportOpen(true)} />}
    </div>
  )
}
