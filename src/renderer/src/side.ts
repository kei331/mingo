// 사이드바: 파일 목록과 목차. 위쪽 탭으로 둘을 오간다.
import type { Translate } from '../../i18n'
import type { FolderTree, SideTab, TreeDir } from '../../shared'
import type { Heading } from './engine'

export interface Side {
  /** 보여줄 탭. null 이면 사이드바를 접는다. */
  show(tab: SideTab | null): void
  setTree(tree: FolderTree | null): void
  /** 지금 열려 있는 파일. 목록에서 강조한다. */
  setCurrent(path: string | null): void
  setHeadings(list: Heading[]): void
  /** 지금 보고 있는 구간의 제목 번호. 없으면 -1 */
  setActive(index: number): void
  /** 언어가 정해진 뒤 문구를 다시 그린다. */
  setTranslate(t: Translate): void
}

interface Options {
  root: HTMLElement
  onTab(tab: SideTab): void
  onOpen(path: string): void
  onPickFolder(): void
  onHeading(index: number): void
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text) node.textContent = text
  return node
}

export function createSide(options: Options): Side {
  const { root } = options
  let t: Translate = (key) => key
  let tab: SideTab | null = null
  let tree: FolderTree | null = null
  let current: string | null = null
  let headings: Heading[] = []
  let active = -1
  /** 펼쳐 둔 폴더의 경로 */
  const open = new Set<string>()

  const tabs = el('div', 'side-tabs')
  const filesTab = el('button')
  const outlineTab = el('button')
  tabs.append(filesTab, outlineTab)
  const body = el('div', 'side-body')
  root.append(tabs, body)
  filesTab.addEventListener('click', () => options.onTab('files'))
  outlineTab.addEventListener('click', () => options.onTab('outline'))

  /** 열려 있는 파일까지 가는 길에 있는 폴더를 펼친다. */
  const reveal = (): void => {
    if (!tree || !current) return
    const walk = (dir: TreeDir): boolean => {
      if (dir.files.some((f) => f.path === current)) return true
      for (const child of dir.dirs) {
        if (walk(child)) {
          open.add(child.path)
          return true
        }
      }
      return false
    }
    walk(tree.node)
  }

  const row = (depth: number, className: string, label: string): HTMLElement => {
    const node = el('div', `side-row ${className}`)
    node.style.paddingLeft = `${10 + depth * 14}px`
    node.append(el('span', 'side-label', label))
    node.title = label
    return node
  }

  const drawDir = (dir: TreeDir, depth: number, into: HTMLElement): void => {
    for (const child of dir.dirs) {
      const isOpen = open.has(child.path)
      const node = row(depth, `dir${isOpen ? ' open' : ''}`, child.name)
      node.addEventListener('click', () => {
        if (isOpen) open.delete(child.path)
        else open.add(child.path)
        draw()
      })
      into.append(node)
      if (isOpen) drawDir(child, depth + 1, into)
    }
    for (const file of dir.files) {
      const node = row(depth, `file${file.path === current ? ' current' : ''}`, file.name.replace(/\.(md|markdown)$/i, ''))
      node.dataset['path'] = file.path
      node.addEventListener('click', () => options.onOpen(file.path))
      into.append(node)
    }
  }

  const drawFiles = (): void => {
    const head = el('div', 'side-head')
    const name = el('span', 'side-folder', tree ? tree.node.name : '')
    name.title = tree?.root ?? ''
    const pick = el('button', '', t('side.openFolder'))
    pick.addEventListener('click', () => options.onPickFolder())
    head.append(name, pick)
    body.append(head)
    if (!tree) {
      body.append(el('p', 'side-note', t('side.noFolder')))
      return
    }
    if (tree.node.dirs.length === 0 && tree.node.files.length === 0) {
      body.append(el('p', 'side-note', t('side.noDocs')))
      return
    }
    const list = el('div', 'side-list')
    drawDir(tree.node, 0, list)
    body.append(list)
    if (tree.truncated) body.append(el('p', 'side-note', t('side.truncated')))
  }

  const drawOutline = (): void => {
    if (headings.length === 0) {
      body.append(el('p', 'side-note', t('side.noHeadings')))
      return
    }
    // 문서가 2단계 제목부터 시작해도 왼쪽에 붙도록, 가장 높은 단계를 기준으로 들여쓴다.
    const top = Math.min(...headings.map((h) => h.level))
    const list = el('div', 'side-list')
    headings.forEach((heading, index) => {
      const node = row(heading.level - top, `heading${index === active ? ' current' : ''}`, heading.text)
      node.addEventListener('click', () => options.onHeading(index))
      list.append(node)
    })
    body.append(list)
  }

  function draw(): void {
    root.hidden = tab === null
    filesTab.textContent = t('side.files')
    outlineTab.textContent = t('side.outline')
    filesTab.classList.toggle('on', tab === 'files')
    outlineTab.classList.toggle('on', tab === 'outline')
    const scrolled = body.scrollTop
    body.replaceChildren()
    if (tab === 'files') drawFiles()
    if (tab === 'outline') drawOutline()
    body.scrollTop = scrolled
  }

  return {
    show(next) {
      tab = next
      draw()
    },
    setTree(next) {
      // 다른 폴더로 바뀌면 펼침 상태를 버린다.
      if (next?.root !== tree?.root) open.clear()
      tree = next
      reveal()
      if (tab === 'files') draw()
    },
    setCurrent(path) {
      current = path
      reveal()
      if (tab === 'files') draw()
    },
    setHeadings(list) {
      if (JSON.stringify(list) === JSON.stringify(headings)) return
      headings = list
      if (tab === 'outline') draw()
    },
    setActive(index) {
      if (index === active) return
      active = index
      if (tab !== 'outline') return
      const rows = body.querySelectorAll('.side-row.heading')
      rows.forEach((node, i) => node.classList.toggle('current', i === index))
      rows[index]?.scrollIntoView({ block: 'nearest' })
    },
    setTranslate(next) {
      t = next
      draw()
    }
  }
}
