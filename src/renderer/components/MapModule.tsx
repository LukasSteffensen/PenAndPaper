// World map: an image of your world with pinned places. Scroll to zoom, drag to pan, drag pins to move them.
import { useEffect, useRef, useState } from 'react'
import type { Place } from '../../shared/types'
import { api } from '../api'
import { newPlace, useEntities } from '../entities'
import { useApp } from '../store'
import { Icon } from './Icons'

const charactersAt = <C extends { name: string; location: string }>(place: Place, characters: C[]): C[] => {
  const n = place.name.trim().toLowerCase()
  return n ? characters.filter((c) => c.location.toLowerCase().includes(n)) : []
}

export function MapModule() {
  const projectPath = useApp((s) => s.project!.path)
  const places = useEntities((s) => s.places)
  const characters = useEntities((s) => s.characters)
  const { add, update } = useEntities.getState()
  const [image, setImage] = useState<string | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const focusId = useApp((s) => s.focusPlaceId)
  const [selectedId, setSelectedId] = useState<string | null>(focusId)
  // Opened from the command palette: show that place.
  useEffect(() => {
    if (!focusId) return
    setSelectedId(focusId)
    useApp.setState({ focusPlaceId: null })
  }, [focusId])
  const [placing, setPlacing] = useState<string | 'new' | null>(null)
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 })
  const viewport = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const panning = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null)
  const draggingPin = useRef<string | null>(null)

  /** Fit the whole map in the viewport. */
  const fit = () => {
    const img = canvas.current?.querySelector('img')
    const vp = viewport.current?.getBoundingClientRect()
    if (!img || !vp || !img.naturalWidth) return
    const zoom = Math.min(vp.width / img.naturalWidth, vp.height / img.naturalHeight) * 0.95
    setView({ zoom, x: (vp.width - img.naturalWidth * zoom) / 2, y: (vp.height - img.naturalHeight * zoom) / 2 })
  }

  useEffect(() => {
    api().map.loadImage(projectPath).then(setImage).catch(() => setImage(null))
  }, [projectPath])

  const chooseImage = async () => {
    setError(null)
    try {
      const img = await api().map.chooseImage(projectPath)
      if (img) {
        setImage(img)
      }
    } catch (err) {
      setError((err as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    }
  }

  const fractionAt = (clientX: number, clientY: number) => {
    const r = canvas.current!.getBoundingClientRect()
    return {
      x: Math.min(1, Math.max(0, (clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (clientY - r.top) / r.height))
    }
  }

  const onWheel = (e: React.WheelEvent) => {
    const vp = viewport.current!.getBoundingClientRect()
    const mx = e.clientX - vp.left
    const my = e.clientY - vp.top
    setView((v) => {
      const zoom = Math.min(8, Math.max(0.2, v.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)))
      const k = zoom / v.zoom
      return { zoom, x: mx - (mx - v.x) * k, y: my - (my - v.y) * k }
    })
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    panning.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false }
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (draggingPin.current) {
      const { x, y } = fractionAt(e.clientX, e.clientY)
      update('places', draggingPin.current, { x, y })
      return
    }
    const p = panning.current
    if (!p) return
    const dx = e.clientX - p.x
    const dy = e.clientY - p.y
    if (Math.abs(dx) + Math.abs(dy) > 3) p.moved = true
    if (p.moved) setView((v) => ({ ...v, x: p.vx + dx, y: p.vy + dy }))
  }

  const onPointerUp = (e: React.PointerEvent) => {
    if (draggingPin.current) {
      draggingPin.current = null
      return
    }
    const p = panning.current
    panning.current = null
    if (!p || p.moved || !placing) return
    const { x, y } = fractionAt(e.clientX, e.clientY)
    if (placing === 'new') {
      const place = newPlace('New place', x, y)
      add('places', place)
      setSelectedId(place.id)
    } else {
      update('places', placing, { x, y })
      setSelectedId(placing)
    }
    setPlacing(null)
  }

  const selected = places.find((p) => p.id === selectedId) ?? null
  const sorted = [...places].sort((a, b) => a.name.localeCompare(b.name))

  return (
    <div className="split-module">
      <div className="map-area">
        <div className="map-toolbar">
          <button className={placing === 'new' ? 'primary' : ''} disabled={!image} onClick={() => setPlacing(placing ? null : 'new')}>
            <Icon.plus /> {placing ? 'Click the map to place it (Esc to cancel)' : 'Add place'}
          </button>
          <button className="tool" title="Zoom in" onClick={() => setView((v) => ({ ...v, zoom: Math.min(8, v.zoom * 1.25) }))}>
            <Icon.plus />
          </button>
          <button className="tool" title="Zoom out" onClick={() => setView((v) => ({ ...v, zoom: Math.max(0.2, v.zoom / 1.25) }))}>
            <Icon.minus />
          </button>
          <button className="tool" title="Fit map to window" onClick={fit}>
            <Icon.focus />
          </button>
          <span className="toolbar-spacer" />
          <button onClick={chooseImage}>{image ? 'Replace map image…' : 'Choose map image…'}</button>
        </div>
        {error && <p className="error map-error">{error}</p>}
        {image === undefined ? null : image === null ? (
          <div className="plan-empty">
            <span className="empty-icon">
              <Icon.map />
            </span>
            <h2>Map your world</h2>
            <p>Add an image of your world: a drawing, a scan or a map made in a tool like Inkarnate or Wonderdraft.</p>
            <button className="primary" onClick={chooseImage}>
              Choose map image…
            </button>
          </div>
        ) : (
          <div
            className={`map-viewport ${placing ? 'placing' : ''}`}
            ref={viewport}
            onWheel={onWheel}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onKeyDown={(e) => e.key === 'Escape' && setPlacing(null)}
            tabIndex={0}
          >
            <div
              className="map-canvas"
              ref={canvas}
              style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}
            >
              <img src={image} alt="World map" draggable={false} onLoad={fit} />
              {places
                .filter((p) => p.x !== null && p.y !== null)
                .map((p) => (
                  <button
                    key={p.id}
                    className={`pin ${p.id === selectedId ? 'selected' : ''}`}
                    style={{ left: `${p.x! * 100}%`, top: `${p.y! * 100}%`, transform: `translate(-50%, -100%) scale(${1 / view.zoom})` }}
                    title={p.name}
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      setSelectedId(p.id)
                      draggingPin.current = p.id
                      viewport.current?.setPointerCapture(e.pointerId)
                    }}
                  >
                    <svg width="26" height="34" viewBox="0 0 26 34" aria-hidden="true">
                      <path d="M13 33s11-12.4 11-20A11 11 0 0 0 2 13c0 7.6 11 20 11 20z" />
                      <circle cx="13" cy="13" r="4.5" />
                    </svg>
                    <span className="pin-label">{p.name}</span>
                  </button>
                ))}
            </div>
          </div>
        )}
      </div>

      <aside className="sidebar right">
        {selected ? (
          <PlaceDetails
            place={selected}
            characters={charactersAt(selected, characters)}
            onClose={() => setSelectedId(null)}
            onPin={() => setPlacing(selected.id)}
          />
        ) : (
          <>
            <div className="sidebar-section-title">
              <span>Places ({places.length})</span>
              <button
                className="icon"
                title="Add place without pin"
                onClick={() => {
                  const p = newPlace()
                  add('places', p)
                  setSelectedId(p.id)
                }}
              >
                <Icon.plus />
              </button>
            </div>
            <ul className="chapter-list">
              {sorted.map((p) => (
                <li key={p.id} className="chapter-row" onClick={() => setSelectedId(p.id)}>
                  <span className="chapter-title">
                    {p.name || 'Unnamed'}
                    <span className="row-sub">
                      {p.x === null ? 'Not on the map yet' : `${charactersAt(p, characters).length || 'No'} characters here`}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </aside>
    </div>
  )
}

function PlaceDetails(props: {
  place: Place
  characters: { id: string; name: string }[]
  onClose(): void
  onPin(): void
}) {
  const { place: p } = props
  const { update, remove } = useEntities.getState()
  const setModule = useApp((s) => s.setModule)
  return (
    <div className="place-details">
      <header className="row-between">
        <button className="link" onClick={props.onClose}>
          ← All places
        </button>
        <button
          className="icon"
          title="Delete place"
          onClick={async () => {
            if (!confirm(`Delete ${p.name}?`)) return
            await remove('places', p.id)
            props.onClose()
          }}
        >
          <Icon.trash />
        </button>
      </header>
      <input
        className="sheet-title"
        value={p.name}
        autoFocus={p.name === 'New place'}
        onFocus={(e) => p.name === 'New place' && e.target.select()}
        onChange={(e) => update('places', p.id, { name: e.target.value })}
      />
      <label className="field">
        <span>Description</span>
        <textarea
          rows={8}
          value={p.description}
          placeholder="What is this place like?"
          onChange={(e) => update('places', p.id, { description: e.target.value })}
        />
      </label>
      <div className="field">
        <span>Characters here</span>
        {props.characters.length ? (
          <div className="chips">
            {props.characters.map((c) => (
              <button key={c.id} className="chip link" onClick={() => setModule('characters')}>
                {c.name}
              </button>
            ))}
          </div>
        ) : (
          <p className="hint">Characters whose location mentions “{p.name}” show up here.</p>
        )}
      </div>
      <div className="row-gap">
        <button onClick={props.onPin}>{p.x === null ? 'Pin on map' : 'Move pin'}</button>
        {p.x !== null && <button onClick={() => update('places', p.id, { x: null, y: null })}>Remove pin</button>}
      </div>
    </div>
  )
}
