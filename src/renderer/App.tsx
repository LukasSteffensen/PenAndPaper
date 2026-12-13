import { useEffect } from 'react'
import { api } from './api'
import { useApp } from './store'
import { Welcome } from './components/Welcome'
import { Workspace } from './components/Workspace'
import { SettingsDialog } from './components/SettingsDialog'
import { spellClient } from './editor/spell-client'
import { grammarClient } from './editor/grammar'

export default function App() {
  const { init, settings, settingsLoaded, project, settingsOpen } = useApp()
  const language = project?.meta.language
  const projectId = project?.meta.id

  useEffect(() => {
    init()
    api().app.onBeforeClose(() => useApp.getState().flushAll())
  }, [init])

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme
  }, [settings.theme])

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
      {project ? <Workspace /> : <Welcome />}
      {settingsOpen && <SettingsDialog />}
    </>
  )
}
