// 사이드바에 보여줄 폴더 트리: 기준 폴더 아래의 md 파일과, md 파일이 들어 있는 하위 폴더.
import { type FSWatcher, watch } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { FolderTree, TreeDir } from '../shared'

const SKIP = new Set(['node_modules'])
/** 너무 큰 폴더(예: 홈 폴더)를 열어도 멈추지 않게 훑는 양을 제한한다. */
const MAX_ENTRIES = 20000
const MAX_DEPTH = 8

const isDoc = (name: string): boolean => /\.(md|markdown)$/i.test(name)
// 맥은 한글 파일 이름을 자모로 풀어서 저장한다. 화면에는 합친 글자로 보여준다.
const shown = (name: string): string => name.normalize('NFC')

export async function scanFolder(root: string): Promise<FolderTree> {
  let budget = MAX_ENTRIES
  let truncated = false

  const walk = async (dir: string, depth: number): Promise<TreeDir | null> => {
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return null
    }
    const node: TreeDir = { name: shown(basename(dir)), path: dir, dirs: [], files: [] }
    entries.sort((a, b) => shown(a.name).localeCompare(shown(b.name), 'ko', { numeric: true }))
    for (const entry of entries) {
      // 숨김 파일·폴더(.git 포함)와 node_modules 는 보여주지 않는다.
      if (entry.name.startsWith('.') || SKIP.has(entry.name)) continue
      if (--budget < 0) {
        truncated = true
        break
      }
      const full = join(dir, entry.name)
      if (entry.isFile() && isDoc(entry.name)) {
        node.files.push({ name: shown(entry.name), path: full })
      } else if (entry.isDirectory()) {
        if (depth >= MAX_DEPTH) {
          truncated = true
          continue
        }
        const child = await walk(full, depth + 1)
        // md 파일이 하나도 없는 폴더는 빼서 트리를 짧게 유지한다.
        if (child && (child.files.length > 0 || child.dirs.length > 0)) node.dirs.push(child)
      }
    }
    return node
  }

  const node = (await walk(root, 0)) ?? { name: shown(basename(root)), path: root, dirs: [], files: [] }
  return { root, node, truncated }
}

/** 창 하나가 보고 있는 폴더. 파일이 생기거나 없어지면 트리를 다시 보낸다. */
export class TreeWatch {
  private root: string | null = null
  private watcher: FSWatcher | null = null
  private timer: NodeJS.Timeout | null = null
  private last = ''

  constructor(private readonly onTree: (tree: FolderTree | null) => void) {}

  set(root: string | null): void {
    if (root === this.root) return
    this.stop()
    this.root = root
    if (!root) {
      this.onTree(null)
      return
    }
    void this.scan()
    try {
      this.watcher = watch(root, { recursive: true }, () => {
        if (this.timer) clearTimeout(this.timer)
        this.timer = setTimeout(() => void this.scan(), 300)
      })
      this.watcher.on('error', () => {})
    } catch {
      this.watcher = null
    }
  }

  private async scan(): Promise<void> {
    const root = this.root
    if (!root) return
    const tree = await scanFolder(root)
    // 훑는 사이에 다른 폴더로 바뀌었으면 버린다.
    if (root !== this.root) return
    const key = JSON.stringify(tree)
    if (key === this.last) return
    this.last = key
    this.onTree(tree)
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer)
    this.watcher?.close()
    this.watcher = null
    this.timer = null
    this.root = null
    this.last = ''
  }
}
