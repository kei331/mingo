// main, preload, renderer 가 함께 쓰는 타입

/** 보기 모드: 기본(렌더링+편집) / 소스 코드(원문+편집) / 읽기 전용(렌더링, 편집 안 됨) */
export type ViewMode = 'normal' | 'source' | 'readonly'

export type Locale = 'ko' | 'en'

/** 테마 설정. system 은 운영체제의 밝게/어둡게 설정을 따른다. */
export type Theme = 'system' | 'light' | 'dark' | 'sepia'
/** 실제로 화면에 쓰이는 테마 */
export type ShownTheme = Exclude<Theme, 'system'>
export type Language = 'system' | Locale

/** 다음 실행 때도 유지되는 설정. 앱 설정 폴더의 settings.json 에 저장한다. */
export interface Settings {
  theme: Theme
  /** 본문 글자 크기(px) */
  fontSize: number
  /** 본문 폭(px). auto 는 창 크기에 맞춘다 (860 / 1024 / 1200). */
  width: number | 'auto'
  language: Language
}

export const DEFAULT_SETTINGS: Settings = { theme: 'system', fontSize: 16, width: 'auto', language: 'system' }
export const THEMES: Theme[] = ['light', 'dark', 'sepia', 'system']
export const FONT_SIZE = { min: 12, max: 24 }
export const WIDTHS = [760, 860, 1024, 1200]

export interface DocFile {
  path: string
  text: string
}

export type SaveResult =
  | { ok: true }
  /** 디스크 내용이 마지막으로 읽은 것과 달라서 쓰지 않았다. disk 가 null 이면 파일이 없어졌다. */
  | { ok: false; conflict: true; disk: string | null }
  | { ok: false; conflict?: false; reason: string }

/** 창이 처음 뜰 때 main 이 알려 주는 것 */
export interface Startup {
  file: DocFile | null
  locale: Locale
  settings: Settings
  /** 자동 시험 종류. 평소에는 null */
  test: 'roundtrip' | 'selftest' | null
}

/** 화면이 main 에 알려 주는 창 상태. 메뉴 체크 표시와 창 제목에 쓴다. */
export interface WindowState {
  title: string
  mode: ViewMode
  /** 사이드바에 보이는 것. 접혀 있으면 null */
  side: SideTab | null
}

export type SideTab = 'files' | 'outline'

export interface TreeFile {
  name: string
  path: string
}

export interface TreeDir {
  name: string
  path: string
  dirs: TreeDir[]
  files: TreeFile[]
}

export interface FolderTree {
  root: string
  node: TreeDir
  /** 폴더가 너무 커서 일부만 훑었다. */
  truncated: boolean
}

export interface RoundtripResult {
  file: string
  /** noedit: 열고 그대로 내보냄 / edit: 첫 제목 끝에 글자 하나를 붙이고 내보냄 */
  mode: 'noedit' | 'edit'
  output?: string
  error?: string
}

export interface Api {
  startup(): Promise<Startup>
  openDialog(): Promise<DocFile | null>
  readFile(path: string): Promise<DocFile | null>
  /** 창에 끌어다 놓은 파일의 경로 */
  pathOf(file: File): string
  saveAsDialog(suggestedName: string): Promise<string | null>
  /** base 는 화면이 마지막으로 알고 있는 디스크 내용. 새 파일이면 null. */
  save(path: string, text: string, base: string | null): Promise<SaveResult>
  /** 이 창이 보고 있는 파일을 알린다. main 이 그 파일의 외부 변경을 감시한다. */
  watch(file: DocFile | null): void
  setState(state: WindowState): void
  openFolderDialog(): Promise<string | null>
  /** 사이드바에 보여줄 폴더를 알린다. main 이 트리를 만들어 보내고, 바뀌면 다시 보낸다. null 이면 그만둔다. */
  watchFolder(root: string | null): void
  onFolderTree(handler: (tree: FolderTree | null) => void): void
  /** 닫기 전 저장을 마쳤으니 창을 닫아도 된다고 알린다. */
  closeReady(): void
  closeCancelled(): void
  onMenu(handler: (command: string) => void): void
  /** 보고 있는 파일이 바깥에서 바뀌었다. disk 가 null 이면 없어졌다. */
  onFileChanged(handler: (disk: string | null) => void): void
  onOpenFile(handler: (file: DocFile) => void): void
  onCloseRequested(handler: () => void): void
  /** 설정을 바꾼다. main 이 저장하고 모든 창에 알린다. */
  setSettings(patch: Partial<Settings>): void
  /** 설정이 바뀌었다 (이 창이나 다른 창, 메뉴에서). locale 은 언어 설정을 풀어낸 결과다. */
  onSettings(handler: (settings: Settings, locale: Locale) => void): void
  // 자동 시험용
  listFixtures(): Promise<DocFile[]>
  writeReport(results: RoundtripResult[]): Promise<void>
}
