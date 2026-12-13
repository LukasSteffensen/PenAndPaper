import { useEffect, useState } from 'react'
import type { SpellLanguage, Theme } from '../../shared/types'
import { grammarClient, type GrammarStatus } from '../editor/grammar'
import { spellClient } from '../editor/spell-client'
import { useApp } from '../store'
import { Modal } from './Modal'

export const LANGUAGES: { id: SpellLanguage; label: string }[] = [
  { id: 'en-US', label: 'English (US)' },
  { id: 'en-GB', label: 'English (UK)' },
  { id: 'de-DE', label: 'German' },
  { id: 'da-DK', label: 'Danish' }
]

const PUBLIC_LT = 'https://api.languagetool.org'
const LOCAL_LT = 'http://localhost:8081'

export function SettingsDialog() {
  const { settings, updateSettings, setSettingsOpen, project, updateMeta } = useApp()
  const [grammarStatus, setGrammarStatus] = useState<GrammarStatus>(grammarClient.status)
  useEffect(() => grammarClient.onStatus(setGrammarStatus), [])
  const close = () => setSettingsOpen(false)
  const meta = project?.meta
  const preset =
    settings.grammar.serverUrl === PUBLIC_LT ? 'public' : settings.grammar.serverUrl === LOCAL_LT ? 'local' : 'custom'

  return (
    <Modal title="Settings" onClose={close}>
      {meta && (
        <section className="settings-section">
          <h3>This book</h3>
          <label className="field">
            <span>Title</span>
            <input value={meta.title} onChange={(e) => updateMeta((m) => ({ ...m, title: e.target.value }))} />
          </label>
          <label className="field">
            <span>Author</span>
            <input value={meta.author} onChange={(e) => updateMeta((m) => ({ ...m, author: e.target.value }))} />
          </label>
          <label className="field">
            <span>Word goal</span>
            <input
              type="number"
              min={0}
              step={1000}
              value={meta.wordTarget}
              onChange={(e) => updateMeta((m) => ({ ...m, wordTarget: Math.max(0, Number(e.target.value) || 0) }))}
            />
          </label>
          <label className="field">
            <span>Language</span>
            <select
              value={meta.language}
              onChange={(e) => updateMeta((m) => ({ ...m, language: e.target.value as SpellLanguage }))}
            >
              {LANGUAGES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          <div className="field">
            <span>Book dictionary</span>
            {meta.customWords.length === 0 ? (
              <p className="hint">No words yet. Right-click an underlined name and choose "Add to dictionary".</p>
            ) : (
              <div className="chips">
                {meta.customWords.map((w) => (
                  <span className="chip" key={w}>
                    {w}
                    <button
                      aria-label={`Remove ${w}`}
                      onClick={() => {
                        updateMeta((m) => ({ ...m, customWords: m.customWords.filter((x) => x !== w) }))
                        spellClient.removeWords([w])
                      }}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      <section className="settings-section">
        <h3>Appearance</h3>
        <label className="field">
          <span>Theme</span>
          <select value={settings.theme} onChange={(e) => updateSettings({ theme: e.target.value as Theme })}>
            <option value="light">Light</option>
            <option value="sepia">Sepia</option>
            <option value="dark">Dark</option>
          </select>
        </label>
        <label className="field">
          <span>Editor font</span>
          <select
            value={settings.editorFont}
            onChange={(e) => updateSettings({ editorFont: e.target.value as typeof settings.editorFont })}
          >
            <option value="serif">Serif</option>
            <option value="sans">Sans-serif</option>
            <option value="mono">Typewriter</option>
          </select>
        </label>
        <label className="field">
          <span>Font size ({settings.editorFontSize}px)</span>
          <input
            type="range"
            min={13}
            max={28}
            value={settings.editorFontSize}
            onChange={(e) => updateSettings({ editorFontSize: Number(e.target.value) })}
          />
        </label>
        <label className="field">
          <span>Page width ({settings.editorWidth}px)</span>
          <input
            type="range"
            min={500}
            max={1100}
            step={20}
            value={settings.editorWidth}
            onChange={(e) => updateSettings({ editorWidth: Number(e.target.value) })}
          />
        </label>
      </section>

      <section className="settings-section">
        <h3>Proofing</h3>
        <label className="check">
          <input
            type="checkbox"
            checked={settings.spellcheck}
            onChange={(e) => updateSettings({ spellcheck: e.target.checked })}
          />
          Underline spelling mistakes (Hunspell, works offline)
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={settings.grammar.enabled}
            onChange={(e) => updateSettings({ grammar: { ...settings.grammar, enabled: e.target.checked } })}
          />
          Check grammar and style with LanguageTool
        </label>
        {settings.grammar.enabled && (
          <>
            <label className="field">
              <span>LanguageTool server</span>
              <select
                value={preset}
                onChange={(e) => {
                  const v = e.target.value
                  const url = v === 'public' ? PUBLIC_LT : v === 'local' ? LOCAL_LT : settings.grammar.serverUrl
                  updateSettings({ grammar: { ...settings.grammar, serverUrl: url } })
                }}
              >
                <option value="local">Local server on this PC (private)</option>
                <option value="public">Public LanguageTool server (sends text online)</option>
                <option value="custom">Custom URL</option>
              </select>
            </label>
            {preset === 'custom' && (
              <label className="field">
                <span>Server URL</span>
                <input
                  value={settings.grammar.serverUrl}
                  onChange={(e) => updateSettings({ grammar: { ...settings.grammar, serverUrl: e.target.value } })}
                />
              </label>
            )}
            {preset === 'local' && (
              <p className="hint">
                Run LanguageTool on this PC, for example with Docker:{' '}
                <code>docker run -d -p 8081:8010 erikvl87/languagetool</code>, or with Java:{' '}
                <code>java -cp languagetool-server.jar org.languagetool.server.HTTPServer --port 8081</code>. Your text
                never leaves your computer.
              </p>
            )}
            {preset === 'public' && (
              <p className="hint">
                Paragraphs you change are sent to languagetool.org for checking (free tier, rate limited). Use a local
                server if your manuscript must stay private.
              </p>
            )}
            <p className={`hint ${grammarStatus.state === 'error' ? 'error' : ''}`}>
              Status:{' '}
              {grammarStatus.state === 'error'
                ? `Can't reach the server (${grammarStatus.message})`
                : grammarStatus.state === 'checking'
                  ? 'Checking…'
                  : grammarStatus.state === 'ok'
                    ? 'Connected'
                    : 'Off'}
            </p>
          </>
        )}
      </section>

      <div className="modal-actions">
        <button className="primary" onClick={close}>
          Done
        </button>
      </div>
    </Modal>
  )
}
