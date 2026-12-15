import { useEffect } from 'react'
import { api } from './api'
import { useApp } from './store'
import { Welcome } from './components/Welcome'
import { Workspace } from './components/Workspace'
import { SettingsDialog } from './components/SettingsDialog'
import { ErrorBoundary, backgroundOutdated } from './components/ErrorBoundary'
import { spellClient } from './editor/spell-client'
import { grammarClient } from './editor/grammar'
import { useEntities } from './entities'
import { endSession } from './ai/runner'
import { useFonts } from './fonts'

export default function App() {
  const { init, settings, settingsLoaded, project, settingsOpen } = useApp()
  const language = project?.meta.language
  const projectId = project?.meta.id

  useEffect(() => {
    init()
    api().app.onBeforeClose(() => useApp.getState().flushAll())
  }, [init])

  // Load characters (and later other sections) with the project, and save them on close.
  const projectPath = project?.path
  useEffect(() => {
    if (!projectPath) {
      useEntities.getState().clear()
      return
    }
    useEntities
      .getState()
      .load(projectPath)
      .then(() => endSession()) // catch up on chapters changed in the last session
      .catch((err) => console.error('Could not load sections', err))
    return useApp.getState().registerFlush(() => useEntities.getState().flush())
  }, [projectPath])

  // Character names and aliases are never flagged as misspelled.
  const characters = useEntities((s) => s.characters)
  useEffect(() => {
    const words = new Set<string>()
    for (const c of characters) for (const n of [c.name, ...c.aliases]) for (const w of n.split(/\s+/)) if (w) words.add(w)
    spellClient.setKnownNames([...words])
  }, [characters])

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme
  }, [settings.theme])

  // Register the fonts imported for the manuscript (e.g. Bookerly) once at start.
  useEffect(() => {
    void useFonts.getState().load()
  }, [])

  // Keep the spell and grammar checkers in step with the project and settings.
  useEffect(() => {
    spellClient.setEnabled(settings.spellcheck)
  }, [settings.spellcheck])

  useEffect(() => {
    if (!language) return
    const words = useApp.getState().project?.meta.customWords ?? []
    spellClient.load(language, words).catch((err) => console.error('Spellcheck failed to load', err))
  }, [language, projectId])

  useEffect(() => {
    grammarClient.configure(settings.grammar.enabled, settings.grammar.serverUrl, language ?? 'en-US')
  }, [settings.grammar.enabled, settings.grammar.serverUrl, language])

  if (!settingsLoaded) return null
  return (
    <>
      <ErrorBoundary area="The app" backLabel="Back to start" onBack={() => void useApp.getState().closeProject()}>
        {project ? <Workspace /> : <Welcome />}
      </ErrorBoundary>
      {settingsOpen && (
        <ErrorBoundary overlay area="Settings" backLabel="Close settings" onBack={() => useApp.getState().setSettingsOpen(false)}>
          <SettingsDialog />
        </ErrorBoundary>
      )}
      {backgroundOutdated() && (
        <div className="outdated-banner" role="alert">
          The app’s background process is out of date, so some features won’t work. Run <code>npm install</code>, then
          start <code>npm run dev</code> again.
        </div>
      )}
    </>
  )
}
