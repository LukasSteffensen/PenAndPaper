import { contextBridge, ipcRenderer } from 'electron'
import type { PenApi } from '../src/shared/types'

const api: PenApi = {
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (s) => ipcRenderer.invoke('settings:set', s)
  },
  project: {
    create: (title, author) => ipcRenderer.invoke('project:create', title, author),
    openDialog: () => ipcRenderer.invoke('project:open-dialog'),
    open: (p) => ipcRenderer.invoke('project:open', p),
    saveMeta: (p, meta) => ipcRenderer.invoke('project:save-meta', p, meta),
    reveal: (p) => ipcRenderer.invoke('project:reveal', p)
  },
  chapter: {
    read: (p, id) => ipcRenderer.invoke('chapter:read', p, id),
    write: (p, file) => ipcRenderer.invoke('chapter:write', p, file),
    remove: (p, id) => ipcRenderer.invoke('chapter:remove', p, id)
  },
  entities: {
    list: (p, kind) => ipcRenderer.invoke('entities:list', p, kind),
    write: (p, kind, entity) => ipcRenderer.invoke('entities:write', p, kind, entity),
    remove: (p, kind, id) => ipcRenderer.invoke('entities:remove', p, kind, id)
  },
  ai: {
    hasClaudeKey: () => ipcRenderer.invoke('ai:has-claude-key'),
    setClaudeKey: (key) => ipcRenderer.invoke('ai:set-claude-key', key),
    readChapter: (p, chapterId, settings) => ipcRenderer.invoke('ai:read-chapter', p, chapterId, settings),
    changedWords: (p, chapterId) => ipcRenderer.invoke('ai:changed-words', p, chapterId)
  },
  map: {
    chooseImage: (p) => ipcRenderer.invoke('map:choose', p),
    loadImage: (p) => ipcRenderer.invoke('map:load', p)
  },
  dictionary: {
    load: (lang) => ipcRenderer.invoke('dictionary:load', lang)
  },
  fonts: {
    list: () => ipcRenderer.invoke('fonts:list'),
    import: () => ipcRenderer.invoke('fonts:import'),
    read: (file) => ipcRenderer.invoke('fonts:read', file),
    remove: (file) => ipcRenderer.invoke('fonts:remove', file)
  },
  grammar: {
    check: (url, text, language) => ipcRenderer.invoke('grammar:check', url, text, language)
  },
  exportFile: (file) => ipcRenderer.invoke('export:save', file),
  app: {
    onBeforeClose: (handler) => {
      ipcRenderer.on('app:before-close', async () => {
        try {
          await handler()
        } finally {
          ipcRenderer.send('app:close-ready')
        }
      })
    },
    toggleFullscreen: () => ipcRenderer.invoke('app:toggle-fullscreen')
  }
}

contextBridge.exposeInMainWorld('api', api)
