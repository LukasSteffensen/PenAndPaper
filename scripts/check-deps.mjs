// Runs before `npm run dev` and `npm run build`: stops early with a clear message when packages from
// package.json are missing, which happens after pulling changes without running `npm install`.
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const wanted = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })
const missing = wanted.filter((name) => !existsSync(path.join('node_modules', ...name.split('/'), 'package.json')))

if (missing.length) {
  console.error(`\nMissing packages: ${missing.join(', ')}`)
  console.error('Run "npm install" first (needed after pulling new changes), then try again.\n')
  process.exit(1)
}
