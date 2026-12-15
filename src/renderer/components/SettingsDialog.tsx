import { useEffect, useRef, useState, type FC } from 'react'
import { api } from '../api'
import type { AppSettings, PageLayout, SpellLanguage, Theme } from '../../shared/types'
import { OLLAMA_CONTEXT_OPTIONS, normalizeOllamaContext } from '../../shared/ollama'
import { applyPreset, PAGE_PRESETS } from '../lib/pages'
import { grammarClient, type GrammarStatus } from '../editor/grammar'
import { spellClient } from '../editor/spell-client'
import { useApp } from '../store'
import { Modal } from './Modal'
import { Icon } from './Icons'
import { useFonts } from '../fonts'
import { fontFamilies, type ImportedFont } from '../../shared/fonts'

export const LANGUAGES: { id: SpellLanguage; label: string }[] = [
  { id: 'en-US', label: 'English (US)' },
  { id: 'en-GB', label: 'English (UK)' },
  { id: 'de-DE', label: 'German' },
  { id: 'da-DK', label: 'Danish' }
]

const PUBLIC_LT = 'https://api.languagetool.org'
const CONTEXT_LABELS: Record<number, string> = {
  8192: '8k: chapters up to about 1,500 words',
  16384: '16k: chapters up to about 5,000 words',
  32768: '32k: chapters up to about 12,000 words (fine on 8 GB GPUs, slower for long ones)',
  65536: '64k: chapters up to about 28,000 words (needs a big GPU)'
}
const LOCAL_LT = 'http://localhost:8081'

const THEMES: { id: Theme; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'sepia', label: 'Sepia' },
  { id: 'dark', label: 'Dark' }
]

export function SettingsDialog() {
  const { settings, updateSettings, setSettingsOpen, project, updateMeta, settingsSection } = useApp()
  const bodyRef = useRef<HTMLDivElement>(null)
  const sections: { id: string; label: string; icon: FC }[] = [
    ...(project ? [{ id: 'book', label: 'This book', icon: Icon.lore }] : []),
    { id: 'appearance', label: 'Appearance', icon: Icon.palette },
    { id: 'page', label: 'Writing page', icon: Icon.page },
    { id: 'proofing', label: 'Proofing', icon: Icon.check },
    { id: 'ai', label: 'AI reader', icon: Icon.ai }
  ]
  const [current, setCurrent] = useState(settingsSection ?? sections[0]!.id)
  const jump = (id: string, smooth = true) => {
    const body = bodyRef.current
    const el = body?.querySelector<HTMLElement>(`#settings-${id}`)
    if (body && el) body.scrollTo({ top: el.offsetTop, behavior: smooth ? 'smooth' : 'instant' })
    setCurrent(id)
  }
  useEffect(() => {
    if (settingsSection) jump(settingsSection, false)
  }, [])
  // Highlight the section being read in the index on the left.
  const onScroll = () => {
    const body = bodyRef.current
    if (!body) return
    const els = [...body.querySelectorAll<HTMLElement>('.settings-section')]
    const top = body.scrollTop + 60
    const atEnd = body.scrollTop + body.clientHeight >= body.scrollHeight - 4
    const hit = atEnd ? els[els.length - 1] : els.filter((el) => el.offsetTop <= top).pop()
    if (hit) setCurrent(hit.id.replace('settings-', ''))
  }
  const [grammarStatus, setGrammarStatus] = useState<GrammarStatus>(grammarClient.status)
  useEffect(() => grammarClient.onStatus(setGrammarStatus), [])
  const close = () => setSettingsOpen(false)
  const meta = project?.meta
  const preset =
    settings.grammar.serverUrl === PUBLIC_LT ? 'public' : settings.grammar.serverUrl === LOCAL_LT ? 'local' : 'custom'

  return (
    <Modal title="Settings" onClose={close} wide raw>
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          {sections.map((sec) => (
            <button key={sec.id} className={current === sec.id ? 'active' : ''} onClick={() => jump(sec.id)}>
              <sec.icon /> {sec.label}
            </button>
          ))}
        </nav>
        <div className="settings-body" ref={bodyRef} onScroll={onScroll}>
          {meta && (
            <section className="settings-section" id="settings-book">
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

          <section className="settings-section" id="settings-appearance">
            <h3>Appearance</h3>
            <div className="field">
              <span>Theme</span>
              <div className="theme-picker" role="radiogroup" aria-label="Theme">
                {THEMES.map((t) => (
                  <button
                    key={t.id}
                    role="radio"
                    aria-checked={settings.theme === t.id}
                    className={`theme-option ${settings.theme === t.id ? 'active' : ''}`}
                    onClick={() => updateSettings({ theme: t.id })}
                  >
                    <span className="theme-preview" data-theme={t.id} aria-hidden="true">
                      <span className="tp-rail" />
                      <span className="tp-page">
                        <span className="tp-line accent" />
                        <span className="tp-line" />
                        <span className="tp-line short" />
                      </span>
                    </span>
                    <span className="theme-label">{t.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <EditorFontField />
          </section>

          <PageSettings />

          <section className="settings-section" id="settings-proofing">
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
        </div>
      </div>
      <footer className="modal-footer">
        <span className="hint">Changes are saved as you make them.</span>
        <button className="primary" onClick={close}>
          Done
        </button>
      </footer>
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
    <section className="settings-section" id="settings-ai">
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
            <span>Largest context size</span>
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
            How much text the model may read at once. Each chapter uses the smallest size it fits in, so short
            chapters stay fast and only long ones use more memory. If a chapter needs more than this, you'll be told.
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

/** A number input in print units that ignores empty or invalid input instead of saving 0. */
function NumberField({
  label,
  value,
  step,
  min,
  max,
  onChange
}: {
  label: string
  value: number
  step: number
  min: number
  max: number
  onChange: (n: number) => void
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        step={step}
        min={min}
        max={max}
        value={value}
        onChange={(e) => {
          const n = Number(e.target.value)
          if (e.target.value !== '' && Number.isFinite(n) && n >= min && n <= max) onChange(n)
        }}
      />
    </label>
  )
}

/** The writing page: a real book page with page breaks, or the free screen layout. */
function PageSettings() {
  const { settings, updateSettings } = useApp()
  const page = settings.page
  const set = (patch: Partial<PageLayout>) => updateSettings({ page: { ...page, ...patch } })

  return (
    <section className="settings-section" id="settings-page">
      <h3>Writing page</h3>
      <label className="field">
        <span>Layout</span>
        <select value={page.mode} onChange={(e) => set({ mode: e.target.value as PageLayout['mode'] })}>
          <option value="book">Book page, with page breaks</option>
          <option value="screen">Free layout, sized for the screen</option>
        </select>
      </label>
      {page.mode === 'screen' ? (
        <>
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
        </>
      ) : (
        <>
          <p className="hint" style={{ marginTop: 0, marginBottom: 10 }}>
            The page shows as much text as a printed page of this size, so you can see where each page ends. Only the
            view changes: your text and its formatting stay exactly as they are.
          </p>
          <label className="field">
            <span>Page size</span>
            <select value={page.preset} onChange={(e) => updateSettings({ page: applyPreset(page, e.target.value) })}>
              {PAGE_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
              <option value="custom">Custom size</option>
            </select>
          </label>
          <div className="field-grid">
            <NumberField
              label="Width (mm)"
              value={page.widthMm}
              step={1}
              min={50}
              max={500}
              onChange={(widthMm) => set({ widthMm, preset: 'custom' })}
            />
            <NumberField
              label="Height (mm)"
              value={page.heightMm}
              step={1}
              min={50}
              max={500}
              onChange={(heightMm) => set({ heightMm, preset: 'custom' })}
            />
          </div>
          <div className="field-grid four">
            <NumberField
              label="Top (mm)"
              value={page.marginTopMm}
              step={1}
              min={0}
              max={100}
              onChange={(marginTopMm) => set({ marginTopMm })}
            />
            <NumberField
              label="Bottom (mm)"
              value={page.marginBottomMm}
              step={1}
              min={0}
              max={100}
              onChange={(marginBottomMm) => set({ marginBottomMm })}
            />
            <NumberField
              label="Inside (mm)"
              value={page.marginInsideMm}
              step={1}
              min={0}
              max={100}
              onChange={(marginInsideMm) => set({ marginInsideMm })}
            />
            <NumberField
              label="Outside (mm)"
              value={page.marginOutsideMm}
              step={1}
              min={0}
              max={100}
              onChange={(marginOutsideMm) => set({ marginOutsideMm })}
            />
          </div>
          <div className="field-grid">
            <NumberField
              label="Text size (pt)"
              value={page.fontSizePt}
              step={0.5}
              min={6}
              max={30}
              onChange={(fontSizePt) => set({ fontSizePt })}
            />
            <NumberField
              label="Line spacing"
              value={page.lineSpacing}
              step={0.05}
              min={1}
              max={3}
              onChange={(lineSpacing) => set({ lineSpacing })}
            />
          </div>
          <label className="field">
            <span>Paragraphs</span>
            <select
              value={page.paragraphs}
              onChange={(e) => set({ paragraphs: e.target.value as PageLayout['paragraphs'] })}
            >
              <option value="indent">Indent the first line (like a printed book)</option>
              <option value="spaced">Blank line between paragraphs</option>
            </select>
          </label>
          <label className="check">
            <input type="checkbox" checked={page.justify} onChange={(e) => set({ justify: e.target.checked })} />
            Justify text (straight right edge, like a printed book)
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={page.showPageBreaks}
              onChange={(e) => set({ showPageBreaks: e.target.checked })}
            />
            Show where each page ends
          </label>
          <label className="field">
            <span>Zoom ({page.zoom}%)</span>
            <input
              type="range"
              min={60}
              max={250}
              step={10}
              value={page.zoom}
              onChange={(e) => set({ zoom: Number(e.target.value) })}
            />
          </label>
        </>
      )}
    </section>
  )
}

/** Manuscript font: Bookerly-first serif, sans, typewriter, or a font the writer imported. */
function EditorFontField() {
  const { settings, updateSettings } = useApp()
  const { fonts, error, importFonts, remove } = useFonts()
  const families = fontFamilies(fonts)
  const value = settings.editorFont === 'imported' ? `imported:${settings.importedFont}` : settings.editorFont
  const hasBookerly = families.some((f) => f.toLowerCase() === 'bookerly')

  const onImport = async () => {
    const added = await importFonts()
    // Use a newly imported font right away, unless it is Bookerly, which the serif setting already uses.
    const pick = added.find((f) => f.toLowerCase() !== 'bookerly')
    if (pick) updateSettings({ editorFont: 'imported', importedFont: pick })
  }

  return (
    <>
      <label className="field">
        <span>Manuscript font</span>
        <select
          value={value}
          onChange={(e) => {
            const v = e.target.value
            if (v.startsWith('imported:')) updateSettings({ editorFont: 'imported', importedFont: v.slice(9) })
            else updateSettings({ editorFont: v as AppSettings['editorFont'] })
          }}
        >
          <option value="serif">Bookerly (book serif)</option>
          <option value="sans">Sans-serif</option>
          <option value="mono">Typewriter</option>
          {families
            .filter((f) => f.toLowerCase() !== 'bookerly')
            .map((f) => (
              <option key={f} value={`imported:${f}`}>
                {f} (imported)
              </option>
            ))}
          {settings.editorFont === 'imported' && !families.includes(settings.importedFont) && (
            <option value={value}>{settings.importedFont} (missing, using the book serif)</option>
          )}
        </select>
        <p className="hint">
          {hasBookerly
            ? 'Bookerly is imported, so the book serif uses it.'
            : 'Bookerly is Amazon’s font, so it can’t come with the app. The book serif uses it when it is installed on this PC or imported below; until then it uses Palatino or Georgia.'}
        </p>
      </label>
      <div className="field">
        <span>Imported fonts</span>
        {fonts.length > 0 && (
          <div className="chips">
            {fonts.map((f) => (
              <span className="chip" key={f.file} title={f.file}>
                {f.family} {styleLabel(f)}
                <button title={`Remove ${f.file}`} onClick={() => remove(f.file)}>
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="row-gap">
          <button className="sm" onClick={onImport}>
            Import font…
          </button>
        </div>
        <p className="hint">
          Pick .ttf, .otf, .woff or .woff2 files (all styles at once: regular, italic, bold). They are copied into the
          app, work offline and are used for every book. Only the look of the page changes, never your text.
        </p>
        {error && <p className="hint error">{error}</p>}
      </div>
    </>
  )
}

const styleLabel = (f: ImportedFont) => {
  const w = f.weight === 400 ? '' : f.weight === 700 ? 'Bold' : String(f.weight)
  const label = [w, f.style === 'italic' ? 'Italic' : ''].filter(Boolean).join(' ')
  return label || 'Regular'
}
