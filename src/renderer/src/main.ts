import { translator, type TextKey, type Translate } from '../../i18n'
import type { Api, DocFile, Locale, Settings, ShownTheme, SideTab, ViewMode } from '../../shared'
import type { Engine } from './engine'
import { createEditor } from './editor'
import { createFind } from './find'
import { setDiagramTheme } from './mermaid'
import { createSettings } from './settings'
import { createSide } from './side'
import { runRoundtrip } from './roundtrip'
// 본문 글꼴(영문·숫자). 한글은 시스템 글꼴로 넘어간다.
import '@fontsource/open-sans/400.css'
import '@fontsource/open-sans/400-italic.css'
import '@fontsource/open-sans/700.css'
import '@fontsource/open-sans/700-italic.css'
import './style.css'

declare global {
  interface Window {
    api: Api
    __test?: unknown
  }
}

/** 입력이 멈춘 뒤 자동 저장까지 기다리는 시간 */
const AUTOSAVE_MS = 1000

const host = document.getElementById('editor') as HTMLElement
const scroller = document.getElementById('scroll') as HTMLElement
const statusBar = document.getElementById('statusbar') as HTMLElement
const statusLabel = document.getElementById('status') as HTMLElement
const modeLabel = document.getElementById('mode') as HTMLElement
const bannerBox = document.getElementById('banner') as HTMLElement
const sideBox = document.getElementById('side') as HTMLElement
const findBox = document.getElementById('find') as HTMLElement
const settingsBox = document.getElementById('settings') as HTMLElement

/** 저장을 멈추고 사용자에게 물어봐야 하는 상황 */
type Banner = { kind: 'conflict'; disk: string } | { kind: 'gone' }

let t: Translate = translator('ko')
let engine: Engine | null = null
/** 열린 파일의 경로. 아직 저장한 적 없는 새 문서면 null */
let path: string | null = null
/** 우리가 알고 있는 디스크 내용. 화면 내용이 이것과 다르면 "수정됨" 이다. */
let base = ''
let mode: ViewMode = 'normal'
let banner: Banner | null = null
let status: { key: TextKey; vars?: Record<string, string> } | null = null
let timer: number | undefined
let lastState = ''
/** 저장이 겹치지 않도록 한 줄로 세운다. */
let queue: Promise<unknown> = Promise.resolve()
/** 사이드바에 보이는 탭. 접혀 있으면 null. 다음 실행 때도 기억한다. */
let sideTab: SideTab | null = (localStorage.getItem('side') as SideTab | null) || null
/** "폴더 열기" 로 고른 폴더. 열린 파일이 이 폴더 밖에 있으면 그 파일의 폴더를 대신 보여준다. */
let pinned: string | null = localStorage.getItem('folder')
let shownFolder: string | null = null

const isDirty = (): boolean => engine !== null && engine.getText() !== base

// ---- 화면 표시 ----

function render(): void {
  const dirty = isDirty()
  const name = path ? (path.split(/[\\/]/).pop() ?? path) : t('doc.untitled')
  modeLabel.textContent = mode === 'normal' ? '' : t(mode === 'source' ? 'mode.source' : 'mode.readonly')
  statusLabel.textContent = status ? t(status.key, status.vars) : dirty ? t('status.edited') : ''
  statusBar.hidden = modeLabel.textContent === '' && statusLabel.textContent === ''

  bannerBox.replaceChildren()
  bannerBox.hidden = banner === null
  if (banner) {
    const text = document.createElement('span')
    text.className = 'text'
    text.textContent = t(banner.kind === 'conflict' ? 'conflict.text' : 'gone.text')
    bannerBox.append(text)
    const add = (key: TextKey, action: () => void): void => {
      const button = document.createElement('button')
      button.textContent = t(key)
      button.addEventListener('click', action)
      bannerBox.append(button)
    }
    if (banner.kind === 'conflict') {
      add('conflict.mine', () => void keepMine())
      add('conflict.theirs', () => takeTheirs())
    } else {
      add('gone.restore', () => void restore())
    }
  }

  const state = { title: (dirty ? '• ' : '') + name, mode, side: sideTab }
  const key = JSON.stringify(state)
  if (key !== lastState) {
    lastState = key
    document.title = state.title
    window.api.setState(state)
  }
}

// ---- 저장 ----

/** 내용이 바뀔 때마다 불린다. 입력이 멈추면 저장한다. */
function touched(): void {
  status = null
  window.clearTimeout(timer)
  if (path && !banner) timer = window.setTimeout(autosave, AUTOSAVE_MS)
  render()
  find.refresh()
}

function autosave(): void {
  if (!engine || !path || banner) return
  // 한글 조합 중에 저장하면 조합이 끊길 수 있으니 끝날 때까지 미룬다.
  if (engine.isComposing()) {
    timer = window.setTimeout(autosave, 300)
    return
  }
  void save()
}

function save(): Promise<boolean> {
  const run = queue.then(writeNow, writeNow)
  queue = run
  return run
}

async function writeNow(): Promise<boolean> {
  if (!engine) return true
  if (!path) return saveAs()
  if (banner) return false
  const text = engine.getText()
  if (text === base) {
    render()
    return true
  }
  const target = path
  status = { key: 'status.saving' }
  render()
  const result = await window.api.save(target, text, base)
  if (path !== target) return false
  if (result.ok) {
    base = text
    status = { key: 'status.saved' }
    // 저장하는 사이에 더 고쳤으면 다시 저장을 예약한다.
    if (isDirty()) touched()
    else render()
    return true
  }
  if (result.conflict) {
    banner = result.disk === null ? { kind: 'gone' } : { kind: 'conflict', disk: result.disk }
    status = null
  } else {
    status = { key: 'status.failed', vars: { reason: result.reason } }
  }
  render()
  return false
}

async function saveAs(): Promise<boolean> {
  if (!engine) return false
  const suggested = path ?? `${t('doc.untitled')}.md`
  const target = await window.api.saveAsDialog(suggested)
  if (!target) return false
  const text = engine.getText()
  const result = await window.api.save(target, text, null)
  if (!result.ok) {
    status = { key: 'status.failed', vars: { reason: result.conflict ? '' : result.reason } }
    render()
    return false
  }
  path = target
  base = text
  banner = null
  status = { key: 'status.saved' }
  window.api.watch({ path: target, text })
  syncSide()
  render()
  return true
}

// ---- 바깥에서 파일이 바뀌었을 때 ----

function onFileChanged(disk: string | null): void {
  if (!engine || !path) return
  if (disk === null) {
    banner = { kind: 'gone' }
    render()
    return
  }
  const mine = engine.getText()
  if (disk === mine) {
    base = disk
    banner = null
    render()
    return
  }
  if (mine === base && !engine.isComposing()) {
    // 내 수정이 없으면 조용히 새 내용을 보여준다.
    const top = scroller.scrollTop
    base = disk
    banner = null
    engine.setText(disk)
    scroller.scrollTop = top
    find.refresh()
    status = { key: 'status.reloaded' }
    render()
    return
  }
  // 내 수정이 있으면 어느 쪽도 버리지 않고 물어본다.
  window.clearTimeout(timer)
  banner = { kind: 'conflict', disk }
  status = null
  render()
}

async function keepMine(): Promise<void> {
  if (banner?.kind !== 'conflict') return
  base = banner.disk
  banner = null
  await save()
}

function takeTheirs(): void {
  if (banner?.kind !== 'conflict' || !engine) return
  base = banner.disk
  banner = null
  engine.setText(base)
  status = { key: 'status.reloaded' }
  render()
  find.refresh()
}

async function restore(): Promise<void> {
  if (!engine || !path) return
  const text = engine.getText()
  const result = await window.api.save(path, text, null)
  if (result.ok) {
    base = text
    banner = null
    status = { key: 'status.saved' }
    window.api.watch({ path, text })
  } else if (!result.conflict) {
    status = { key: 'status.failed', vars: { reason: result.reason } }
  }
  render()
}

// ---- 문서 열기, 방식·모드 바꾸기 ----

async function show(file: DocFile | null): Promise<void> {
  window.clearTimeout(timer)
  if (engine) await engine.destroy()
  path = file?.path ?? null
  base = file?.text ?? ''
  banner = null
  status = null
  // 파일을 새로 열면 항상 기본 모드로 시작한다.
  mode = 'normal'
  engine = await createEditor(host, base, touched)
  window.api.watch(file)
  scroller.scrollTop = 0
  render()
  syncSide()
  find.refresh()
  engine.focus()
}

/** 지금 문서를 떠나도 되는지. 저장할 수 있으면 저장하고, 안 되면 버릴지 묻는다. */
async function leave(): Promise<boolean> {
  window.clearTimeout(timer)
  if (!isDirty()) return true
  if (path && !banner && (await save())) return true
  return confirm(t('discard.confirm'))
}

async function openFile(file: DocFile | null): Promise<void> {
  if (!file) return
  if (await leave()) await show(file)
}

async function reload(): Promise<void> {
  if (!engine || !path) return
  if (isDirty() && !confirm(t('discard.confirm'))) return
  const file = await window.api.readFile(path)
  if (!file) return
  window.clearTimeout(timer)
  base = file.text
  banner = null
  engine.setText(base)
  status = { key: 'status.reloaded' }
  render()
  find.refresh()
}

// 메뉴에서 모드를 고르면 켜고, 이미 켜진 모드를 다시 고르면 기본 모드로 돌아간다.
// 소스 코드 모드와 읽기 전용 모드는 함께 켤 수 없다.
async function toggleMode(target: ViewMode): Promise<void> {
  if (!engine) return
  mode = mode === target ? 'normal' : target
  const top = scroller.scrollTop
  await engine.setMode(mode)
  scroller.scrollTop = top
  render()
  find.refresh()
  if (mode !== 'readonly') engine.focus()
}

async function closeRequested(): Promise<void> {
  window.clearTimeout(timer)
  if (!isDirty()) return window.api.closeReady()
  if (path && !banner && (await save())) return window.api.closeReady()
  if (confirm(t('close.unsaved'))) window.api.closeReady()
  else window.api.closeCancelled()
}

// ---- 사이드바: 파일 목록과 목차 ----

const dirOf = (file: string): string => file.replace(/[\\/][^\\/]*$/, '')
const inside = (file: string, folder: string): boolean =>
  file.startsWith(folder.endsWith('/') || folder.endsWith('\\') ? folder : folder + (folder.includes('\\') ? '\\' : '/'))

const side = createSide({
  root: sideBox,
  onTab: (tab) => showSide(tab),
  onOpen: (target) => {
    if (target !== path) void window.api.readFile(target).then(openFile)
  },
  onPickFolder: () => void pickFolder(),
  onHeading: (index) => gotoHeading(index)
})

/** 사이드바가 보여줄 폴더를 정하고, 목록·목차를 지금 상태에 맞춘다. */
function syncSide(): void {
  const folder = sideTab !== 'files' ? null : pinned && (!path || inside(path, pinned)) ? pinned : path ? dirOf(path) : pinned
  if (folder !== shownFolder) {
    shownFolder = folder
    window.api.watchFolder(folder)
  }
  side.setCurrent(path)
  refreshOutline()
}

function showSide(tab: SideTab | null): void {
  sideTab = tab
  localStorage.setItem('side', tab ?? '')
  if (tab) localStorage.setItem('sideLast', tab)
  side.show(tab)
  syncSide()
  render()
}

/** 메뉴의 "파일 목록" / "목차": 이미 그 탭이 보이면 접고, 아니면 그 탭을 편다. */
const toggleSide = (tab: SideTab): void => showSide(sideTab === tab ? null : tab)

async function pickFolder(): Promise<void> {
  const folder = await window.api.openFolderDialog()
  if (!folder) return
  pinned = folder
  localStorage.setItem('folder', folder)
  if (sideTab !== 'files') showSide('files')
  else syncSide()
}

function refreshOutline(): void {
  if (!engine) return
  side.setHeadings(engine.headings())
  markActiveHeading()
}

/** 화면 맨 위를 지난 마지막 제목이 "지금 보고 있는 구간" 이다. */
function markActiveHeading(): void {
  if (!engine || sideTab !== 'outline') return
  const line = scroller.getBoundingClientRect().top + 40
  const tops = engine.headingTops()
  // 맨 위에서는 첫 제목을 보고 있는 것으로 친다.
  let active = tops.length > 0 ? 0 : -1
  for (let i = 0; i < tops.length; i++) {
    if (tops[i] <= line) active = i
  }
  side.setActive(active)
}

function gotoHeading(index: number): void {
  const move = (): void => {
    const top = engine?.headingTops()[index]
    if (top !== undefined) scroller.scrollTop += top - scroller.getBoundingClientRect().top - 12
  }
  move()
  // 소스 코드 모드는 화면 밖 줄의 높이를 어림하므로, 한 번 옮긴 뒤 다시 맞춘다.
  requestAnimationFrame(move)
  // 화면에 처음 들어온 코드 블록은 그때 높이가 정해져 위치가 밀린다. 자리가 잡힌 뒤 한 번 더 맞춘다.
  window.setTimeout(move, 150)
}

// ---- 찾기·바꾸기 ----

const find = createFind({
  root: findBox,
  engine: () => engine,
  canReplace: () => mode !== 'readonly',
  reveal(y) {
    const box = scroller.getBoundingClientRect()
    if (y < box.top + 60 || y > box.bottom - 80) scroller.scrollTop += y - (box.top + box.height / 3)
  },
  onClose: () => {
    if (mode !== 'readonly') engine?.focus()
  }
})

// ---- 설정: 테마, 글자 크기, 본문 폭, 언어 ----

const settingsPanel = createSettings({
  root: settingsBox,
  onChange: (patch) => window.api.setSettings(patch),
  onClose: () => {
    if (mode !== 'readonly') engine?.focus()
  }
})

let settings: Settings | null = null
let locale: Locale = 'ko'
let shownTheme: ShownTheme = 'light'
const systemDark = window.matchMedia('(prefers-color-scheme: dark)')

/** 설정의 테마를 실제 테마로 푼다. "시스템 설정 따르기" 면 운영체제의 밝게/어둡게를 본다. */
function applyTheme(): void {
  if (!settings) return
  const next: ShownTheme = settings.theme === 'system' ? (systemDark.matches ? 'dark' : 'light') : settings.theme
  document.documentElement.dataset.theme = next
  if (next === shownTheme) return
  shownTheme = next
  setDiagramTheme(next)
  engine?.redrawDiagrams()
}
systemDark.addEventListener('change', applyTheme)

function applySettings(next: Settings, nextLocale: Locale): void {
  settings = next
  const root = document.documentElement
  root.style.setProperty('--size', `${next.fontSize}px`)
  // auto 면 style.css 의 창 크기별 폭을 그대로 쓴다.
  if (next.width === 'auto') root.style.removeProperty('--width')
  else root.style.setProperty('--width', `${next.width}px`)
  applyTheme()
  settingsPanel.set(next)
  if (nextLocale !== locale || root.lang !== nextLocale) {
    locale = nextLocale
    t = translator(locale)
    root.lang = locale
    side.setTranslate(t)
    find.setTranslate(t)
    settingsPanel.setTranslate(t)
  }
  render()
}

// ---- 시작 ----

const COMMANDS: Record<string, () => unknown> = {
  open: async () => openFile(await window.api.openDialog()),
  save: () => save(),
  saveAs: () => saveAs(),
  reload: () => reload(),
  'mode:source': () => toggleMode('source'),
  'mode:readonly': () => toggleMode('readonly'),
  openFolder: () => pickFolder(),
  'side:toggle': () => showSide(sideTab ? null : ((localStorage.getItem('sideLast') as SideTab | null) || 'files')),
  'side:files': () => toggleSide('files'),
  'side:outline': () => toggleSide('outline'),
  find: () => find.open(false),
  replace: () => find.open(true),
  findNext: () => find.step(1),
  findPrev: () => find.step(-1),
  settings: () => (settingsPanel.isOpen() ? settingsPanel.close() : settingsPanel.open())
}

async function start(): Promise<void> {
  const startup = await window.api.startup()
  applySettings(startup.settings, startup.locale)
  side.show(sideTab)
  if (startup.test === 'roundtrip') {
    await runRoundtrip(host)
    return
  }

  window.api.onMenu((command) => void COMMANDS[command]?.())
  window.api.onFileChanged(onFileChanged)
  window.api.onOpenFile((file) => void openFile(file))
  window.api.onCloseRequested(() => void closeRequested())
  window.api.onFolderTree((tree) => side.setTree(tree))
  window.api.onSettings(applySettings)

  // 편집기 화면이 바뀌면(입력, 모드 전환, 다시 불러오기) 목차를 다시 읽는다.
  let outlineTimer: number | undefined
  new MutationObserver(() => {
    window.clearTimeout(outlineTimer)
    outlineTimer = window.setTimeout(refreshOutline, 250)
  }).observe(host, { childList: true, subtree: true, characterData: true })
  let scrollQueued = false
  scroller.addEventListener('scroll', () => {
    if (scrollQueued) return
    scrollQueued = true
    requestAnimationFrame(() => {
      scrollQueued = false
      markActiveHeading()
    })
  })

  // 창에 md 파일을 끌어다 놓으면 연다.
  window.addEventListener('dragover', (e) => {
    if (e.dataTransfer?.types.includes('Files')) e.preventDefault()
  })
  window.addEventListener(
    'drop',
    (e) => {
      const dropped = e.dataTransfer?.files[0]
      if (!dropped) return
      e.preventDefault()
      e.stopPropagation()
      const target = window.api.pathOf(dropped)
      if (/\.(md|markdown)$/i.test(target)) void window.api.readFile(target).then(openFile)
    },
    true
  )

  if (startup.test === 'selftest') {
    // 자동 시험이 화면을 조작하고 들여다보는 통로. 평소 실행에는 없다.
    window.__test = {
      open: async (target: string) => show(await window.api.readFile(target)),
      insert: (text: string) => engine?.appendToFirstHeading(text) ?? false,
      mode: (target: ViewMode) => toggleMode(target),
      action: (name: 'mine' | 'theirs' | 'restore') =>
        name === 'mine' ? keepMine() : name === 'theirs' ? takeTheirs() : restore(),
      snapshot: () => ({
        text: engine?.getText() ?? '',
        dirty: isDirty(),
        banner: banner?.kind ?? null,
        mode
      }),
      side: (tab: SideTab | null) => showSide(tab),
      pin: (folder: string | null) => {
        pinned = folder
        syncSide()
      },
      sideRows: () => [...sideBox.querySelectorAll('.side-row')].map((n) => `${n.classList.contains('dir') ? 'D' : n.classList.contains('current') ? '*' : ''}${n.textContent}`),
      clickRow: (label: string) =>
        [...sideBox.querySelectorAll<HTMLElement>('.side-row')].find((n) => n.textContent === label)?.click(),
      headings: () => engine?.headings() ?? [],
      headingOffset: (index: number) => (engine?.headingTops()[index] ?? NaN) - scroller.getBoundingClientRect().top,
      path: () => path,
      find: (query: string) => {
        if (!find.isOpen()) find.open(true)
        return find.run(query)
      },
      replaceAll: (text: string) => find.replaceAll(text),
      closeFind: () => find.close(),
      setSettings: (patch: Partial<Settings>) => window.api.setSettings(patch),
      look: () => {
        const style = (node: Element): CSSStyleDeclaration => getComputedStyle(node)
        const text = host.querySelector('.ProseMirror p, .cm-line') ?? host
        return {
          theme: document.documentElement.dataset.theme,
          lang: document.documentElement.lang,
          background: style(document.body).backgroundColor,
          color: style(text).color,
          fontSize: style(text).fontSize,
          width: style(host).maxWidth,
          diagrams: host.querySelectorAll('.preview svg').length,
          diagramFill: style(host.querySelector('.preview svg .node rect, .preview svg rect') ?? host).fill,
          sideTab: sideBox.querySelector('.side-tabs button')?.textContent ?? '',
          settingsOpen: settingsPanel.isOpen(),
          settingsTitle: settingsBox.querySelector('h2')?.textContent ?? ''
        }
      },
      command: (name: string) => COMMANDS[name]?.()
    }
  }

  await show(startup.file)
}

void start()
