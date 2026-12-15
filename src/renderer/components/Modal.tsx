import { useEffect, type ReactNode } from 'react'
import { Icon } from './Icons'

/** A dialog with a blurred backdrop. Children go in a scrolling body, unless `raw` lets them lay out the body. */
export function Modal({
  title,
  onClose,
  children,
  wide,
  raw
}: {
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
  raw?: boolean
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <button className="icon" onClick={onClose} aria-label="Close" title="Close (Esc)">
            <Icon.close />
          </button>
        </header>
        {raw ? children : <div className="modal-body">{children}</div>}
      </div>
    </div>
  )
}
