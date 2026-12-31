// 찾기·바꾸기 막대. 찾는 일 자체는 편집기(Engine)가 하고, 여기서는 입력과 "몇 번째 결과인지" 만 관리한다.
import type { Translate } from '../../i18n'
import type { Engine } from './engine'

export interface Find {
  open(withReplace: boolean): void
  close(): void
  isOpen(): boolean
  step(direction: 1 | -1): void
  /** 문서 내용이나 모드가 바뀌었을 때 결과를 다시 찾는다. 커서와 스크롤은 건드리지 않는다. */
  refresh(): void
  setTranslate(t: Translate): void
  /** 시험용 */
  run(query: string): number
  replaceAll(text: string): number
}

interface Options {
  root: HTMLElement
  engine(): Engine | null
  /** 바꾸기를 쓸 수 있는지 (읽기 전용 모드에서는 안 된다) */
  canReplace(): boolean
  /** 세로 위치 y(px, 창 기준)가 화면에 보이게 스크롤한다. */
  reveal(y: number): void
  onClose(): void
}

export function createFind(options: Options): Find {
  const { root } = options
  let t: Translate = (key) => key
  let withReplace = false
  let count = 0
  let current = -1

  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = ''): HTMLElementTagNameMap[K] => {
    const node = document.createElement(tag)
    if (className) node.className = className
    return node
  }
  const findRow = make('div', 'find-row')
  const query = make('input')
  const label = make('span', 'find-count')
  const prev = make('button')
  const next = make('button')
  const matchCase = make('button', 'find-case')
  const close = make('button')
  findRow.append(query, label, prev, next, matchCase, close)
  const replaceRow = make('div', 'find-row')
  const replacement = make('input')
  const replaceOne = make('button')
  const replaceEvery = make('button')
  replaceRow.append(replacement, replaceOne, replaceEvery)
  root.append(findRow, replaceRow)
  query.type = 'text'
  replacement.type = 'text'
  query.spellcheck = false
  replacement.spellcheck = false
  prev.textContent = '↑'
  next.textContent = '↓'
  matchCase.textContent = 'Aa'
  close.textContent = '✕'

  const isOpen = (): boolean => !root.hidden
  const caseOn = (): boolean => matchCase.classList.contains('on')

  const draw = (): void => {
    query.placeholder = t('find.placeholder')
    replacement.placeholder = t('find.replacePlaceholder')
    prev.title = t('find.prev')
    next.title = t('find.next')
    matchCase.title = t('find.matchCase')
    close.title = t('find.close')
    replaceOne.textContent = t('find.replace')
    replaceEvery.textContent = t('find.replaceAll')
    replaceRow.hidden = !(withReplace && options.canReplace())
    label.textContent =
      query.value === ''
        ? ''
        : count === 0
          ? t('find.none')
          : t('find.count', { current: String(current + 1), total: String(count) })
    label.classList.toggle('none', query.value !== '' && count === 0)
  }

  const revealCurrent = (): void => {
    const show = (): void => {
      const y = options.engine()?.matchTop(current)
      if (y !== null && y !== undefined) options.reveal(y)
    }
    show()
    // 소스 코드 모드는 화면 밖 줄의 높이를 어림하므로, 한 번 옮긴 뒤 다시 맞춘다.
    requestAnimationFrame(show)
  }

  /** 다시 찾는다. keep 이 true 면 보던 결과 번호를 유지하고 커서·스크롤을 건드리지 않는다. */
  const search = (keep: boolean): void => {
    const engine = options.engine()
    if (!engine || !isOpen()) return
    const found = engine.findAll(query.value, caseOn())
    count = found.count
    if (count === 0) current = -1
    else if (keep && current >= 0) current = Math.min(current, count - 1)
    else current = found.nearest
    if (current >= 0) {
      engine.showMatch(current, !keep)
      if (!keep) revealCurrent()
    }
    draw()
  }

  const step = (direction: 1 | -1): void => {
    const engine = options.engine()
    if (!engine || count === 0) return
    current = (current + direction + count) % count
    engine.showMatch(current, true)
    revealCurrent()
    draw()
  }

  const doReplace = (): void => {
    const engine = options.engine()
    if (!engine || current < 0 || !options.canReplace()) return
    engine.replaceMatch(current, replacement.value)
    // 바꾼 자리 다음 결과가 같은 번호로 당겨진다.
    const at = current
    search(true)
    if (count > 0) {
      current = Math.min(at, count - 1)
      engine.showMatch(current, true)
      revealCurrent()
      draw()
    }
  }

  const doReplaceAll = (): number => {
    const engine = options.engine()
    if (!engine || count === 0 || !options.canReplace()) return 0
    const done = engine.replaceAll(replacement.value)
    search(true)
    return done
  }

  const shut = (): void => {
    if (!isOpen()) return
    root.hidden = true
    options.engine()?.clearFind()
    count = 0
    current = -1
    options.onClose()
  }

  query.addEventListener('input', () => search(false))
  matchCase.addEventListener('click', () => {
    matchCase.classList.toggle('on')
    search(false)
  })
  prev.addEventListener('click', () => step(-1))
  next.addEventListener('click', () => step(1))
  close.addEventListener('click', shut)
  replaceOne.addEventListener('click', doReplace)
  replaceEvery.addEventListener('click', () => void doReplaceAll())
  root.addEventListener('keydown', (e) => {
    // 한글 조합을 끝내는 Enter 는 넘어가지 않게 한다.
    if (e.isComposing) return
    if (e.key === 'Escape') {
      e.preventDefault()
      shut()
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (e.target === replacement) doReplace()
      else step(e.shiftKey ? -1 : 1)
    }
  })

  return {
    open(replace) {
      withReplace = replace
      root.hidden = false
      draw()
      query.focus()
      query.select()
      search(false)
    },
    close: shut,
    isOpen,
    step(direction) {
      if (!isOpen()) this.open(false)
      else step(direction)
    },
    refresh() {
      if (isOpen()) search(true)
    },
    setTranslate(next) {
      t = next
      draw()
    },
    run(text) {
      query.value = text
      search(false)
      return count
    },
    replaceAll(text) {
      replacement.value = text
      return doReplaceAll()
    }
  }
}
