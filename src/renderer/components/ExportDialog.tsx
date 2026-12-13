import { useState } from 'react'
import { api } from '../api'
import { bookToHtml, bookToMarkdown, bookToText, type BookForExport } from '../lib/text'
import { useApp } from '../store'
import { Modal } from './Modal'

type Format = 'md' | 'html' | 'txt'

const FORMATS: Record<Format, { label: string; ext: string; render: (b: BookForExport) => string }> = {
  md: { label: 'Markdown (.md)', ext: 'md', render: bookToMarkdown },
  html: { label: 'Web page (.html), opens in Word and browsers', ext: 'html', render: bookToHtml },
  txt: { label: 'Plain text (.txt)', ext: 'txt', render: bookToText }
}

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const { project, flushAll } = useApp()
  const [format, setFormat] = useState<Format>('md')
  const [selected, setSelected] = useState<Set<string>>(() => new Set(project?.meta.chapters.map((c) => c.id)))
  const [status, setStatus] = useState<string | null>(null)
  if (!project) return null
  const { meta } = project

  const doExport = async () => {
    setStatus('Exporting…')
    try {
      await flushAll()
      const chapters = []
      for (const c of meta.chapters) {
        if (!selected.has(c.id)) continue
        const file = await api().chapter.read(project.path, c.id)
        chapters.push({ title: c.title, doc: file?.doc ?? { type: 'doc', content: [] } })
      }
      const f = FORMATS[format]
      const saved = await api().exportFile({
        defaultName: `${meta.title}.${f.ext}`,
        content: f.render({ title: meta.title, author: meta.author, chapters }),
        filters: [{ name: f.label, extensions: [f.ext] }]
      })
      setStatus(saved ? `Saved to ${saved}` : null)
    } catch (err) {
      setStatus(`Export failed: ${(err as Error).message}`)
    }
  }

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  return (
    <Modal title="Export book" onClose={onClose}>
      <label className="field">
        <span>Format</span>
        <select value={format} onChange={(e) => setFormat(e.target.value as Format)}>
          {Object.entries(FORMATS).map(([k, f]) => (
            <option key={k} value={k}>
              {f.label}
            </option>
          ))}
        </select>
      </label>
      <div className="field">
        <span>Chapters</span>
        <div className="checklist">
          {meta.chapters.map((c) => (
            <label key={c.id}>
              <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggle(c.id)} /> {c.title}
            </label>
          ))}
        </div>
      </div>
      {status && <p className="hint">{status}</p>}
      <div className="modal-actions">
        <button onClick={onClose}>Close</button>
        <button className="primary" onClick={doExport} disabled={!selected.size}>
          Export…
        </button>
      </div>
    </Modal>
  )
}
