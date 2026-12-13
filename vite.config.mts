import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Strict Content-Security-Policy for the packaged app. Left out in dev, where Vite injects inline scripts.
const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
  "font-src 'self' data:; worker-src 'self' blob:; connect-src 'self'"

const cspPlugin = {
  name: 'inject-csp',
  apply: 'build' as const,
  transformIndexHtml: (html: string) =>
    html.replace('<!--CSP-->', `<meta http-equiv="Content-Security-Policy" content="${CSP}" />`)
}

export default defineConfig({
  root: 'src/renderer',
  base: './',
  plugins: [react(), cspPlugin],
  worker: { format: 'es' },
  build: {
    outDir: '../../dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000
  },
  server: { port: 5173, strictPort: true }
})
