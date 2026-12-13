// Catches a crash in part of the app and shows a way back instead of a blank window.
import { Component, type ReactNode } from 'react'

interface Props {
  /** What crashed, e.g. "Settings". */
  area: string
  /** Label and action for the way back, e.g. "Close settings". */
  backLabel: string
  onBack(): void
  /** Show the message over the rest of the app (for dialogs). */
  overlay?: boolean
  children: ReactNode
}

export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error) {
    console.error(`${this.props.area} crashed:`, error)
  }

  private back = () => {
    this.setState({ error: null })
    this.props.onBack()
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const panel = (
      <div className="crash-panel" role="alert">
        <h2>{this.props.area} ran into a problem</h2>
        <p className="muted">Your writing is saved. You can go back and keep working.</p>
        <pre className="crash-message">{error.message}</pre>
        {outdatedHint()}
        <div className="row-gap">
          <button className="primary" onClick={this.back}>
            {this.props.backLabel}
          </button>
          <button onClick={() => location.reload()}>Reload the app</button>
        </div>
      </div>
    )
    return this.props.overlay ? <div className="modal-backdrop">{panel}</div> : panel
  }
}

/** When running from source, an old build of the background process is the usual cause. */
function outdatedHint() {
  if (!backgroundOutdated()) return null
  return (
    <p className="hint">
      The app’s background process is older than its window. If you run it from source, run <code>npm install</code>,
      then start <code>npm run dev</code> again.
    </p>
  )
}

/** True if the preload script lacks APIs this version of the window needs. */
export function backgroundOutdated(): boolean {
  const api = (window as unknown as { api?: Record<string, unknown> }).api
  return !api || !api.ai || !api.map || !api.entities
}
