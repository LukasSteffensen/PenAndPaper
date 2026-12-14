import { useEffect, useState } from 'react'
import { api } from '../api'
import type { SpellLanguage, Theme } from '../../shared/types'
import { OLLAMA_CONTEXT_OPTIONS, normalizeOllamaContext } from '../../shared/ollama'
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
const CONTEXT_LABELS: Record<number, string> = {
  8192: '8k: fastest, short chapters only (up to about 1,500 words)',
  16384: '16k: good for 8 GB GPUs (up to about 5,000 words)',
  32768: '32k: long chapters, needs more memory (up to about 12,000 words)',
  65536: '64k: up to about 28,000 words, slow without a big GPU'
}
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

      <AiSettingsSection />

      <div className="modal-actions">
        <button className="primary" onClick={close}>
          Done
        </button>
      </div>
    </Modal>
  )
}

function AiSettingsSection() {
  const { settings, updateSettings } = useApp()
  const ai = settings.ai
  const setAi = (patch: Partial<typeof ai>) => updateSettings({ ai: { ...ai, ...patch } })
  const [hasKey, setHasKey] = useState<boolean | null>(null)
  const [key, setKey] = useState('')
  useEffect(() => {
    api().ai.hasClaudeKey().then(setHasKey)
  }, [])

  return (
    <section className="settings-section">
      <h3>AI reader</h3>
      <p className="hint" style={{ marginTop: 0, marginBottom: 10 }}>
        Reads your chapters and fills in characters, lore, places, the plan and chapter summaries. It never writes or
        changes your text.
      </p>
      <label className="field">
        <span>AI</span>
        <select value={ai.provider} onChange={(e) => setAi({ provider: e.target.value as typeof ai.provider })}>
          <option value="off">Off</option>
          <option value="claude">Claude (your API key, online)</option>
          <option value="ollama">Ollama (local model, private)</option>
        </select>
      </label>
      {ai.provider === 'claude' && (
        <>
          <div className="field">
            <span>Claude API key</span>
            {hasKey ? (
              <div className="row-gap">
                <span className="hint" style={{ margin: 0, alignSelf: 'center' }}>
                  A key is saved (encrypted on this PC).
                </span>
                <button onClick={() => api().ai.setClaudeKey(null).then(() => setHasKey(false))}>Remove key</button>
              </div>
            ) : (
              <div className="row-gap">
                <input
                  type="password"
                  placeholder="sk-ant-…"
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  style={{ flex: 1 }}
                />
                <button
                  className="primary"
                  disabled={!key.trim()}
                  onClick={() =>
                    api()
                      .ai.setClaudeKey(key)
                      .then(() => {
                        setKey('')
                        setHasKey(true)
                      })
                  }
                >
                  Save key
                </button>
              </div>
            )}
            <p className="hint">
              Create a key at console.anthropic.com (Settings, API keys). Usage is billed to that account. Chapter text
              is sent to Anthropic when a chapter is read.
            </p>
          </div>
          <label className="field">
            <span>Model</span>
            <input value={ai.claudeModel} onChange={(e) => setAi({ claudeModel: e.target.value.trim() })} />
          </label>
        </>
      )}
      {ai.provider === 'ollama' && (
        <>
          <label className="field">
            <span>Ollama URL</span>
            <input value={ai.ollamaUrl} onChange={(e) => setAi({ ollamaUrl: e.target.value.trim() })} />
          </label>
          <label className="field">
            <span>Model</span>
            <input value={ai.ollamaModel} onChange={(e) => setAi({ ollamaModel: e.target.value.trim() })} />
          </label>
          <label className="field">
            <span>Context size</span>
            <select
              value={normalizeOllamaContext(ai.ollamaContext)}
              onChange={(e) => setAi({ ollamaContext: Number(e.target.value) })}
            >
              {OLLAMA_CONTEXT_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {CONTEXT_LABELS[n]}
                </option>
              ))}
            </select>
          </label>
          <p className="hint">
            How much text the model reads at once. Smaller is faster and fits on a GPU with less memory (8 GB: try
            16k). If a chapter is too long for it, you'll be told which size to choose.
          </p>
          <p className="hint">
            Install Ollama from ollama.com, then run for example <code>ollama pull qwen2.5:14b</code>. Bigger models give
            better results. Nothing leaves your PC.
          </p>
        </>
      )}
      {ai.provider !== 'off' && (
        <>
          <label className="field">
            <span>When to read</span>
            <select value={ai.autoMode} onChange={(e) => setAi({ autoMode: e.target.value as typeof ai.autoMode })}>
              <option value="manual">Only when I press "Read with AI"</option>
              <option value="session">Automatically at the end of a writing session</option>
            </select>
          </label>
          {ai.autoMode === 'session' && (
            <>
              <label className="field">
                <span>Only read chapters with at least this many changed words</span>
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={ai.minChangedWords}
                  onChange={(e) => setAi({ minChangedWords: Math.max(0, Number(e.target.value) || 0) })}
                />
              </label>
              <p className="hint">
                A session ends when you stop writing for 10 minutes. If you close the book or the app first, the
                chapters are read the next time you open the book. Smaller edits add up until they reach the limit.
              </p>
            </>
          )}
        </>
      )}
    </section>
  )
}
