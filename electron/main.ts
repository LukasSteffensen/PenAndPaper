import { app, BrowserWindow, dialog, ipcMain, net, safeStorage, shell } from 'electron'
import { aiReadChapter } from './ai/reader'
import { changedWordsSinceRead, rememberReadText } from './ai-cache'
import { importFonts, listFonts, readFont, removeFont } from './fonts'
import { FONT_EXTENSIONS } from '../src/shared/fonts'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import {
  createProject,
  openProject,
  readChapter,
  removeChapter,
  listEntities,
  writeEntity,
  removeEntity,
  loadMapImage,
  setMapImage,
  MAP_EXTENSIONS,
  saveMeta,
  writeChapter,
  writeFileAtomic,
  PROJECT_FILE
} from './project-store'
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type AiSettings,
  type ChapterFile,
  type EntityKind,
  type ExportFile,
  type GrammarResult,
  type ProjectMeta,
  type SpellLanguage
} from '../src/shared/types'

const DICTIONARY_PACKAGES: Record<SpellLanguage, string> = {
  'en-US': 'dictionary-en',
  'en-GB': 'dictionary-en-gb',
  'de-DE': 'dictionary-de',
  'da-DK': 'dictionary-da'
}

// Test hooks (used by the automated smoke test): a separate settings folder and a fixed folder for new books.
if (process.env.PEN_USER_DATA) app.setPath('userData', process.env.PEN_USER_DATA)
const TEST_CREATE_DIR = process.env.PEN_TEST_CREATE_DIR

let mainWindow: BrowserWindow | null = null
let closeConfirmed = false

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json')
const claudeKeyFile = () => path.join(app.getPath('userData'), 'claude-key.bin')

/** The Claude API key is encrypted with the OS keychain (DPAPI on Windows) and never sent to the renderer. */
async function getClaudeKey(): Promise<string | null> {
  if (process.env.PEN_TEST_CLAUDE_KEY) return process.env.PEN_TEST_CLAUDE_KEY
  try {
    const data = await fs.readFile(claudeKeyFile())
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(data) : data.toString('utf8')
  } catch {
    return null
  }
}

async function setClaudeKey(key: string | null): Promise<void> {
  if (!key) {
    await fs.rm(claudeKeyFile(), { force: true })
    return
  }
  await fs.mkdir(app.getPath('userData'), { recursive: true })
  const data = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(key.trim()) : Buffer.from(key.trim())
  await fs.writeFile(claudeKeyFile(), data)
}

async function readSettings(): Promise<AppSettings> {
  try {
    const raw = JSON.parse(await fs.readFile(settingsFile(), 'utf8'))
    return {
      ...DEFAULT_SETTINGS,
      ...raw,
      grammar: { ...DEFAULT_SETTINGS.grammar, ...(raw.grammar ?? {}) },
      ai: { ...DEFAULT_SETTINGS.ai, ...(raw.ai ?? {}) },
      page: { ...DEFAULT_SETTINGS.page, ...(raw.page ?? {}) }
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

function dictionaryDir(lang: SpellLanguage): string {
  const pkg = DICTIONARY_PACKAGES[lang]
  if (!pkg) throw new Error(`Unknown language ${lang}`)
  return app.isPackaged
    ? path.join(process.resourcesPath, 'dictionaries', pkg)
    : path.join(app.getAppPath(), 'node_modules', pkg)
}

function createWindow() {
  closeConfirmed = false
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'Pen and Paper',
    autoHideMenuBar: true,
    backgroundColor: '#f6f4ef',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // We use our own Hunspell-based spellchecker so it works the same everywhere.
      spellcheck: false
    }
  })

  const devUrl = process.env.VITE_DEV_SERVER_URL
  if (devUrl) mainWindow.loadURL(devUrl)
  else mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))

  // Open external links in the browser, never inside the app.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (devUrl && url.startsWith(devUrl)) return
    event.preventDefault()
  })

  // Give the renderer a chance to flush unsaved text before the window closes.
  mainWindow.on('close', (event) => {
    if (closeConfirmed || !mainWindow) return
    event.preventDefault()
    const win = mainWindow
    const done = () => {
      closeConfirmed = true
      win.close()
    }
    const timer = setTimeout(done, 4000)
    ipcMain.once('app:close-ready', () => {
      clearTimeout(timer)
      done()
    })
    win.webContents.send('app:before-close')
  })
  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

function registerIpc() {
  ipcMain.handle('settings:get', () => readSettings())
  ipcMain.handle('settings:set', async (_e, settings: AppSettings) => {
    await fs.mkdir(app.getPath('userData'), { recursive: true })
    await writeFileAtomic(settingsFile(), JSON.stringify(settings, null, 2))
  })

  ipcMain.handle('project:create', async (_e, title: string, author: string) => {
    if (TEST_CREATE_DIR) return createProject(TEST_CREATE_DIR, title, author)
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Choose where to create the book folder',
      buttonLabel: 'Create book here',
      properties: ['openDirectory', 'createDirectory']
    })
    if (res.canceled || !res.filePaths[0]) return null
    return createProject(res.filePaths[0], title, author)
  })

  ipcMain.handle('project:open-dialog', async () => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Open a book',
      properties: ['openFile'],
      filters: [{ name: 'Pen and Paper book', extensions: ['json'] }]
    })
    if (res.canceled || !res.filePaths[0]) return null
    const file = res.filePaths[0]
    if (path.basename(file) !== PROJECT_FILE) {
      throw new Error(`Please select the ${PROJECT_FILE} file inside a book folder.`)
    }
    return openProject(file)
  })

  ipcMain.handle('project:open', (_e, p: string) => openProject(p))
  ipcMain.handle('project:save-meta', (_e, p: string, meta: ProjectMeta) => saveMeta(p, meta))
  ipcMain.handle('project:reveal', (_e, p: string) => shell.openPath(p))

  ipcMain.handle('chapter:read', (_e, p: string, id: string) => readChapter(p, id))
  ipcMain.handle('chapter:write', (_e, p: string, file: ChapterFile) => writeChapter(p, file))
  ipcMain.handle('chapter:remove', (_e, p: string, id: string) => removeChapter(p, id))

  ipcMain.handle('entities:list', (_e, p: string, kind: EntityKind) => listEntities(p, kind))
  ipcMain.handle('entities:write', (_e, p: string, kind: EntityKind, entity: { id: string }) => writeEntity(p, kind, entity))
  ipcMain.handle('entities:remove', (_e, p: string, kind: EntityKind, id: string) => removeEntity(p, kind, id))

  ipcMain.handle('ai:has-claude-key', async () => !!(await getClaudeKey()))
  ipcMain.handle('ai:set-claude-key', (_e, key: string | null) => setClaudeKey(key))
  ipcMain.handle('ai:read-chapter', async (_e, p: string, chapterId: string, settings: AiSettings) => {
    const { text, ...response } = await aiReadChapter(p, chapterId, settings, getClaudeKey)
    await rememberReadText(p, chapterId, text)
    return response
  })
  ipcMain.handle('ai:changed-words', (_e, p: string, chapterId: string) => changedWordsSinceRead(p, chapterId))

  ipcMain.handle('map:choose', async (_e, p: string) => {
    if (process.env.PEN_TEST_MAP_IMAGE) return setMapImage(p, process.env.PEN_TEST_MAP_IMAGE)
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Choose a world map image',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: MAP_EXTENSIONS }]
    })
    if (res.canceled || !res.filePaths[0]) return null
    return setMapImage(p, res.filePaths[0])
  })
  ipcMain.handle('map:load', (_e, p: string) => loadMapImage(p))

  ipcMain.handle('fonts:list', () => listFonts())
  ipcMain.handle('fonts:import', async () => {
    if (process.env.PEN_TEST_FONT_FILES) return importFonts(process.env.PEN_TEST_FONT_FILES.split(path.delimiter))
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Import font files',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Fonts', extensions: FONT_EXTENSIONS }]
    })
    if (res.canceled || !res.filePaths.length) return null
    return importFonts(res.filePaths)
  })
  ipcMain.handle('fonts:read', (_e, file: string) => readFont(String(file)))
  ipcMain.handle('fonts:remove', (_e, file: string) => removeFont(String(file)))

  ipcMain.handle('dictionary:load', async (_e, lang: SpellLanguage) => {
    const dir = dictionaryDir(lang)
    const [aff, dic] = await Promise.all([
      fs.readFile(path.join(dir, 'index.aff'), 'utf8'),
      fs.readFile(path.join(dir, 'index.dic'), 'utf8')
    ])
    return { aff, dic }
  })

  ipcMain.handle(
    'grammar:check',
    async (_e, serverUrl: string, text: string, language: string): Promise<GrammarResult> => {
      try {
        const url = new URL('/v2/check', serverUrl).toString()
        const body = new URLSearchParams({ text, language })
        const res = await net.fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
          body: body.toString()
        })
        if (!res.ok) return { ok: false, error: `LanguageTool answered ${res.status} ${res.statusText}`, matches: [] }
        const json = (await res.json()) as {
          matches: {
            offset: number
            length: number
            message: string
            shortMessage?: string
            replacements: { value: string }[]
            rule: { id: string; issueType?: string }
          }[]
        }
        return {
          ok: true,
          matches: json.matches.map((m) => ({
            offset: m.offset,
            length: m.length,
            message: m.message,
            shortMessage: m.shortMessage ?? '',
            replacements: m.replacements.slice(0, 6).map((r) => r.value),
            ruleId: m.rule.id,
            issueType: m.rule.issueType ?? 'grammar'
          }))
        }
      } catch (err) {
        return { ok: false, error: (err as Error).message, matches: [] }
      }
    }
  )

  ipcMain.handle('export:save', async (_e, file: ExportFile) => {
    const res = await dialog.showSaveDialog(mainWindow!, {
      title: 'Export book',
      defaultPath: file.defaultName,
      filters: file.filters
    })
    if (res.canceled || !res.filePath) return null
    await fs.writeFile(res.filePath, file.content, 'utf8')
    return res.filePath
  })

  ipcMain.handle('app:toggle-fullscreen', () => {
    if (!mainWindow) return false
    const next = !mainWindow.isFullScreen()
    mainWindow.setFullScreen(next)
    return next
  })
}

app.whenReady().then(() => {
  registerIpc()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
