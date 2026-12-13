// Bundles the Electron main and preload scripts with esbuild.
import { context, build } from 'esbuild'

const watch = process.argv.includes('--watch')
const options = {
  entryPoints: { main: 'electron/main.ts', preload: 'electron/preload.ts' },
  outdir: 'dist-electron',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron'],
  sourcemap: true,
  minify: !watch,
  logLevel: 'info'
}

if (watch) {
  const ctx = await context(options)
  await ctx.watch()
} else {
  await build(options)
}
