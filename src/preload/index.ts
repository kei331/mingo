import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { Api, DocFile, FolderTree, Locale, Settings } from '../shared'

// 화면 쪽 코드는 여기 적힌 기능만 쓸 수 있다.
const api: Api = {
  startup: () => ipcRenderer.invoke('startup'),
  openDialog: () => ipcRenderer.invoke('file:open-dialog'),
  readFile: (path) => ipcRenderer.invoke('file:read', path),
  pathOf: (file) => webUtils.getPathForFile(file),
  saveAsDialog: (name) => ipcRenderer.invoke('file:save-as-dialog', name),
  save: (path, text, base) => ipcRenderer.invoke('file:save', path, text, base),
  watch: (file) => ipcRenderer.send('file:watch', file),
  setState: (state) => ipcRenderer.send('window:state', state),
  openFolderDialog: () => ipcRenderer.invoke('folder:open-dialog'),
  watchFolder: (root) => ipcRenderer.send('folder:watch', root),
  onFolderTree: (handler) => {
    ipcRenderer.on('folder:tree', (_e, tree: FolderTree | null) => handler(tree))
  },
  closeReady: () => ipcRenderer.send('window:close-ready'),
  closeCancelled: () => ipcRenderer.send('window:close-cancelled'),
  onMenu: (handler) => {
    ipcRenderer.on('menu', (_e, command: string) => handler(command))
  },
  onFileChanged: (handler) => {
    ipcRenderer.on('file:changed', (_e, disk: string | null) => handler(disk))
  },
  onOpenFile: (handler) => {
    ipcRenderer.on('file:open', (_e, file: DocFile) => handler(file))
  },
  onCloseRequested: (handler) => {
    ipcRenderer.on('window:close-requested', () => handler())
  },
  setSettings: (patch) => ipcRenderer.send('settings:set', patch),
  onSettings: (handler) => {
    ipcRenderer.on('settings:changed', (_e, settings: Settings, locale: Locale) => handler(settings, locale))
  },
  listFixtures: () => ipcRenderer.invoke('fixtures:list'),
  writeReport: (results) => ipcRenderer.invoke('report:write', results)
}

contextBridge.exposeInMainWorld('api', api)
