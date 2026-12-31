import { app, BrowserWindow, dialog, ipcMain, Menu, type MenuItemConstructorOptions, nativeTheme } from 'electron'
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { resolveLocale, translator, type TextKey } from '../i18n'
import { type DocFile, type Locale, type SaveResult, type Settings, type Startup, THEMES, type WindowState } from '../shared'
import { FileWatch, readDoc, saveDoc } from './files'
import { getSettings, loadSettings, onSettingsChanged, updateSettings } from './settings'
import { registerTestIpc, runSelftest, takeShots } from './tests'
import { TreeWatch } from './tree'

const args = process.argv.slice(app.isPackaged ? 1 : 2)
// 시험과 캡처는 개발 중에만 쓴다. 묶인 앱에서는 켜지지 않는다.
const DEV = !app.isPackaged
const TEST: Startup['test'] = !DEV
  ? null
  : args.includes('--roundtrip')
    ? 'roundtrip'
    : args.includes('--selftest')
      ? 'selftest'
      : null
const SHOT = DEV && args.includes('--shot')
const ROOT = app.getAppPath()

// 시험은 사용자의 실제 설정·백업 폴더를 건드리지 않게 따로 둔다.
if (TEST || SHOT) app.setPath('userData', join(ROOT, 'reports', 'userdata'))

let locale: Locale = 'ko'
let t = translator(locale)

// ---- 설정 ----

/** 설정을 메뉴 언어와 운영체제 쪽 모양(대화상자, 스크롤 막대)에 반영한다. */
function useSettings(settings: Settings): void {
  locale = resolveLocale(settings.language, app.getLocale())
  t = translator(locale)
  // 세피아는 밝은 테마로 친다.
  nativeTheme.themeSource = settings.theme === 'system' ? 'system' : settings.theme === 'dark' ? 'dark' : 'light'
}

/** 창이 뜨는 순간 흰 바탕이 번쩍이지 않게, 테마의 바탕색으로 창을 만든다. */
function windowColor(): string {
  const theme = getSettings().theme
  const shown = theme === 'system' ? (nativeTheme.shouldUseDarkColors ? 'dark' : 'light') : theme
  return shown === 'dark' ? '#22272e' : shown === 'sepia' ? '#f4ecd8' : '#ffffff'
}

onSettingsChanged((settings) => {
  useSettings(settings)
  buildMenu()
  const entry = focused()
  if (entry) syncMenu(entry)
  for (const { win } of wins.values()) {
    if (!win.isDestroyed()) win.webContents.send('settings:changed', settings, locale)
  }
})

// ---- 창 ----

interface Win {
  win: BrowserWindow
  watch: FileWatch
  tree: TreeWatch
  /** 창이 뜰 때 열 파일 */
  initial: DocFile | null
  state: WindowState | null
  canClose: boolean
}

const wins = new Map<number, Win>()

function focused(): Win | undefined {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  return win ? wins.get(win.webContents.id) : undefined
}

function send(command: string): void {
  focused()?.win.webContents.send('menu', command)
}

function createWindow(file: DocFile | null): Win {
  const win = new BrowserWindow({
    width: 1100,
    height: 900,
    show: TEST === null,
    backgroundColor: windowColor(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  const id = win.webContents.id
  const entry: Win = {
    win,
    watch: new FileWatch((disk) => {
      if (!win.isDestroyed()) win.webContents.send('file:changed', disk)
    }),
    tree: new TreeWatch((tree) => {
      if (!win.isDestroyed()) win.webContents.send('folder:tree', tree)
    }),
    initial: file,
    state: null,
    canClose: false
  }
  wins.set(id, entry)

  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  // 닫기 전에 화면이 저장을 마칠 기회를 준다.
  win.on('close', (e) => {
    if (entry.canClose) return
    e.preventDefault()
    win.webContents.send('window:close-requested')
  })
  win.on('closed', () => {
    entry.watch.stop()
    entry.tree.stop()
    wins.delete(id)
    if (quitting && wins.size === 0) app.quit()
  })
  win.on('focus', () => syncMenu(entry))
  // 문서 안의 링크가 앱 창을 다른 곳으로 보내지 못하게 한다.
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  return entry
}

function syncMenu(entry: Win): void {
  const menu = Menu.getApplicationMenu()
  const state = entry.state
  if (!menu || !state) return
  const check = (id: string, on: boolean): void => {
    const item = menu.getMenuItemById(id)
    if (item) item.checked = on
  }
  check('mode:source', state.mode === 'source')
  check('mode:readonly', state.mode === 'readonly')
  check('side:toggle', state.side !== null)
  check('side:files', state.side === 'files')
  check('side:outline', state.side === 'outline')
}

// ---- 메뉴 ----

function buildMenu(): void {
  const name = app.name
  const isMac = process.platform === 'darwin'
  const fileItems: MenuItemConstructorOptions[] = [
    { label: t('menu.new'), accelerator: 'CmdOrCtrl+N', click: () => createWindow(null) },
    { label: t('menu.open'), accelerator: 'CmdOrCtrl+O', click: () => send('open') },
    { label: t('menu.openFolder'), accelerator: 'CmdOrCtrl+Shift+O', click: () => send('openFolder') },
    { type: 'separator' },
    { label: t('menu.save'), accelerator: 'CmdOrCtrl+S', click: () => send('save') },
    { label: t('menu.saveAs'), accelerator: 'CmdOrCtrl+Shift+S', click: () => send('saveAs') },
    { label: t('menu.reload'), click: () => send('reload') },
    { type: 'separator' },
    { role: 'close', label: t('menu.close') }
  ]
  // 윈도우에는 앱 이름 메뉴가 없으므로 종료를 파일 메뉴에 둔다.
  const settingsItem: MenuItemConstructorOptions = {
    label: t('menu.settings'),
    accelerator: 'CmdOrCtrl+,',
    click: () => send('settings')
  }
  if (!isMac) {
    fileItems.push({ type: 'separator' }, settingsItem, { type: 'separator' }, { role: 'quit', label: t('menu.quit', { app: name }) })
  }
  const theme = getSettings().theme

  const template: MenuItemConstructorOptions[] = [
    { label: t('menu.file'), submenu: fileItems },
    {
      label: t('menu.edit'),
      submenu: [
        { role: 'undo', label: t('menu.undo') },
        { role: 'redo', label: t('menu.redo') },
        { type: 'separator' },
        { role: 'cut', label: t('menu.cut') },
        { role: 'copy', label: t('menu.copy') },
        { role: 'paste', label: t('menu.paste') },
        { role: 'selectAll', label: t('menu.selectAll') },
        { type: 'separator' },
        { label: t('menu.find'), accelerator: 'CmdOrCtrl+F', click: () => send('find') },
        { label: t('menu.findNext'), accelerator: 'CmdOrCtrl+G', click: () => send('findNext') },
        { label: t('menu.findPrev'), accelerator: 'CmdOrCtrl+Shift+G', click: () => send('findPrev') },
        { label: t('menu.replace'), accelerator: 'CmdOrCtrl+Alt+F', click: () => send('replace') }
      ]
    },
    {
      label: t('menu.view'),
      submenu: [
        {
          id: 'side:toggle',
          label: t('menu.sidebar'),
          type: 'checkbox',
          accelerator: 'CmdOrCtrl+Shift+L',
          click: () => send('side:toggle')
        },
        {
          id: 'side:files',
          label: t('menu.sideFiles'),
          type: 'checkbox',
          accelerator: 'CmdOrCtrl+Shift+3',
          click: () => send('side:files')
        },
        {
          id: 'side:outline',
          label: t('menu.sideOutline'),
          type: 'checkbox',
          accelerator: 'CmdOrCtrl+Shift+1',
          click: () => send('side:outline')
        },
        { type: 'separator' },
        {
          id: 'mode:source',
          label: t('menu.modeSource'),
          type: 'checkbox',
          accelerator: 'CmdOrCtrl+/',
          click: () => send('mode:source')
        },
        {
          id: 'mode:readonly',
          label: t('menu.modeReadonly'),
          type: 'checkbox',
          accelerator: 'CmdOrCtrl+Shift+/',
          click: () => send('mode:readonly')
        },
        { type: 'separator' },
        { role: 'zoomIn', label: t('menu.zoomIn') },
        { role: 'zoomOut', label: t('menu.zoomOut') },
        { role: 'resetZoom', label: t('menu.zoomReset') },
        { role: 'togglefullscreen', label: t('menu.fullscreen') },
        { type: 'separator' },
        { role: 'toggleDevTools', label: t('menu.devtools') }
      ]
    },
    {
      label: t('menu.theme'),
      submenu: THEMES.map((value) => ({
        label: t(`theme.${value}` as TextKey),
        type: 'radio' as const,
        checked: theme === value,
        click: () => void updateSettings({ theme: value })
      }))
    },
    {
      label: t('menu.window'),
      submenu: [
        { role: 'minimize', label: t('menu.minimize') },
        { role: 'zoom', label: t('menu.zoom') },
        ...(isMac ? [{ type: 'separator' as const }, { role: 'front' as const, label: t('menu.front') }] : [])
      ]
    }
  ]
  if (isMac) {
    template.unshift({
      label: name,
      submenu: [
        { role: 'about', label: t('menu.about', { app: name }) },
        { type: 'separator' },
        settingsItem,
        { type: 'separator' },
        { role: 'hide', label: t('menu.hide', { app: name }) },
        { role: 'hideOthers', label: t('menu.hideOthers') },
        { role: 'unhide', label: t('menu.unhide') },
        { type: 'separator' },
        { role: 'quit', label: t('menu.quit', { app: name }) }
      ]
    })
  }
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

// ---- 화면과 주고받는 것 ----

const markdownFilter = (): Electron.FileFilter[] => [{ name: t('dialog.markdown'), extensions: ['md', 'markdown'] }]

ipcMain.handle('startup', (e): Startup => {
  const entry = wins.get(e.sender.id)
  return { file: entry?.initial ?? null, locale, settings: getSettings(), test: TEST }
})

ipcMain.handle('file:open-dialog', async (e): Promise<DocFile | null> => {
  const entry = wins.get(e.sender.id)
  if (!entry) return null
  const result = await dialog.showOpenDialog(entry.win, { properties: ['openFile'], filters: markdownFilter() })
  if (result.canceled || result.filePaths.length === 0) return null
  return readDoc(result.filePaths[0])
})

ipcMain.handle('file:read', (_e, path: string) => readDoc(path))

ipcMain.handle('file:save-as-dialog', async (e, suggested: string): Promise<string | null> => {
  const entry = wins.get(e.sender.id)
  if (!entry) return null
  const result = await dialog.showSaveDialog(entry.win, { defaultPath: suggested, filters: markdownFilter() })
  return result.canceled || !result.filePath ? null : result.filePath
})

ipcMain.handle('file:save', (e, path: string, text: string, base: string | null): SaveResult => {
  const result = saveDoc(path, text, base)
  if (result.ok) wins.get(e.sender.id)?.watch.saved(text)
  return result
})

ipcMain.on('file:watch', (e, file: DocFile | null) => {
  wins.get(e.sender.id)?.watch.set(file)
})

ipcMain.handle('folder:open-dialog', async (e): Promise<string | null> => {
  const entry = wins.get(e.sender.id)
  if (!entry) return null
  const result = await dialog.showOpenDialog(entry.win, { properties: ['openDirectory'] })
  return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0]
})

ipcMain.on('folder:watch', (e, root: string | null) => {
  wins.get(e.sender.id)?.tree.set(root)
})

ipcMain.on('window:state', (e, state: WindowState) => {
  const entry = wins.get(e.sender.id)
  if (!entry) return
  entry.state = state
  entry.win.setTitle(state.title)
  if (entry.win.isFocused() || wins.size === 1) syncMenu(entry)
})

ipcMain.on('settings:set', (_e, patch: Partial<Settings>) => {
  updateSettings(patch)
})

// 저장하지 않은 문서의 닫기를 사용자가 취소했다. 종료도 함께 취소한다.
ipcMain.on('window:close-cancelled', () => {
  quitting = false
})

ipcMain.on('window:close-ready', (e) => {
  const entry = wins.get(e.sender.id)
  if (!entry) return
  entry.canClose = true
  entry.win.close()
})

// ---- 시작 ----

function fileArgs(list: string[]): string[] {
  return list
    .filter((a) => !a.startsWith('-'))
    .map((a) => resolve(a))
    .filter((p) => /\.(md|markdown)$/i.test(p) && existsSync(p) && statSync(p).isFile())
}

// Finder 에서 파일을 열면 (맥) 준비 전에도 이 알림이 올 수 있다.
const pending: string[] = []
app.on('open-file', (e, path) => {
  e.preventDefault()
  if (app.isReady()) createWindow(readDoc(path))
  else pending.push(path)
})

void app.whenReady().then(() => {
  useSettings(loadSettings())
  buildMenu()
  if (DEV) registerTestIpc(ROOT)

  if (TEST === 'selftest') {
    const entry = createWindow(null)
    entry.win.webContents.once('did-finish-load', () => void runSelftest(ROOT, entry.win))
    return
  }
  if (SHOT) {
    // 예제 문서의 복사본을 연다. 캡처 중에 원본이 바뀌지 않게 한다.
    const copy = join(ROOT, 'reports', 'shot', 'guide.md')
    mkdirSync(join(ROOT, 'reports', 'shot'), { recursive: true })
    copyFileSync(join(ROOT, 'samples', 'guide.md'), copy)
    const doc = readDoc(copy)
    const entry = createWindow(doc)
    entry.win.webContents.once('did-finish-load', () => void takeShots(ROOT, entry.win))
    return
  }

  const paths = [...fileArgs(args), ...pending]
  if (paths.length === 0) createWindow(null)
  for (const path of paths) createWindow(readDoc(path))

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow(null)
  })
})

// 종료(Cmd+Q)는 창마다 저장을 마친 뒤에 끝낸다. 창이 닫기를 한 번 미루기 때문에,
// 여기서 모든 창에 닫기를 요청하고 마지막 창이 닫히면 다시 종료한다.
let quitting = false
app.on('before-quit', (e) => {
  if (wins.size === 0) return
  e.preventDefault()
  quitting = true
  for (const { win } of [...wins.values()]) win.close()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' || TEST || SHOT) app.quit()
})
