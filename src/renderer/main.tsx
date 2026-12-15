import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
// Bundled fonts (no network): Inter for the interface, Newsreader for titles. See docs/design.md.
import '@fontsource-variable/inter'
import '@fontsource-variable/newsreader'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary area="Pen and Paper" backLabel="Try again" onBack={() => {}}>
      <App />
    </ErrorBoundary>
  </StrictMode>
)
