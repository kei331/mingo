// 파일 읽기, 안전한 저장, 백업, 외부 변경 감시
import { app } from 'electron'
import {
  chmodSync,
  copyFileSync,
  existsSync,
  type FSWatcher,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  unlinkSync,
  watch,
  writeFileSync
} from 'node:fs'
import { basename, dirname, join } from 'node:path'
import type { DocFile, SaveResult } from '../shared'

export function readDoc(path: string): DocFile | null {
  try {
    return { path, text: readFileSync(path, 'utf8') }
  } catch {
    return null
  }
}

function readOrNull(path: string): string | null {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return null
  }
}

// 이번 실행에서 처음 고치는 파일은 쓰기 전에 원본을 한 부 남겨 둔다.
const backedUp = new Set<string>()
const KEEP_BACKUPS = 100

function backupOnce(path: string): void {
  if (backedUp.has(path) || !existsSync(path)) return
  backedUp.add(path)
  try {
    const dir = join(app.getPath('userData'), 'backups')
    mkdirSync(dir, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    copyFileSync(path, join(dir, `${stamp}__${basename(path)}`))
    const old = readdirSync(dir).sort().slice(0, -KEEP_BACKUPS)
    for (const name of old) unlinkSync(join(dir, name))
  } catch {
    // 백업 실패가 저장을 막지는 않는다.
  }
}

/**
 * 안전한 저장.
 * 1. 디스크 내용이 화면이 알고 있는 것(base)과 다르면 쓰지 않고 충돌로 돌려준다.
 *    AI 나 다른 프로그램이 그 사이에 고친 내용을 덮어쓰지 않기 위해서다.
 * 2. 임시 파일에 다 쓴 뒤 이름을 바꿔치기한다. 쓰는 도중 앱이 죽어도 원본은 온전하다.
 */
export function saveDoc(path: string, text: string, base: string | null): SaveResult {
  try {
    const exists = existsSync(path)
    if (base !== null) {
      const disk = exists ? readOrNull(path) : null
      if (disk !== base) return { ok: false, conflict: true, disk }
    }
    // 바로가기(심볼릭 링크)면 가리키는 실제 파일을 고친다.
    const target = exists ? realpathSync(path) : path
    if (exists) backupOnce(target)
    const temp = join(dirname(target), `.${basename(target)}.saving-${process.pid}`)
    writeFileSync(temp, text, 'utf8')
    if (exists) chmodSync(temp, statSync(target).mode)
    renameSync(temp, target)
    return { ok: true }
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : String(e) }
  }
}

/**
 * 파일 하나의 외부 변경을 지켜본다.
 * 폴더를 지켜보는 이유: 많은 프로그램이 "새 파일을 쓰고 바꿔치기" 로 저장하는데,
 * 파일 자체를 지켜보면 바꿔치기된 뒤로는 알림이 오지 않는다.
 */
export class FileWatch {
  private watcher: FSWatcher | null = null
  private timer: NodeJS.Timeout | null = null
  private path: string | null = null
  /** 화면이 알고 있는 디스크 내용. 이것과 같으면 알리지 않는다 (우리가 방금 저장한 경우 포함). */
  private known: string | null = null

  constructor(private readonly onChange: (disk: string | null) => void) {}

  set(file: DocFile | null): void {
    this.stop()
    if (!file) return
    this.path = file.path
    this.known = file.text
    try {
      const name = basename(file.path)
      this.watcher = watch(dirname(file.path), (_event, changed) => {
        if (changed && changed !== name) return
        if (this.timer) clearTimeout(this.timer)
        this.timer = setTimeout(() => this.check(), 120)
      })
    } catch {
      this.watcher = null
    }
  }

  /** 우리가 저장한 내용을 기억해서, 그 저장으로 생긴 알림은 무시한다. */
  saved(text: string): void {
    this.known = text
  }

  private check(): void {
    if (!this.path) return
    const disk = readOrNull(this.path)
    if (disk === this.known) return
    this.known = disk
    this.onChange(disk)
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer)
    this.watcher?.close()
    this.watcher = null
    this.timer = null
    this.path = null
    this.known = null
  }
}
