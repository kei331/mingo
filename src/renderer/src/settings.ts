// 설정 화면: 테마, 글자 크기, 본문 폭, 언어. 고르는 즉시 반영하고 저장한다 (저장 버튼 없음).
import type { TextKey, Translate } from '../../i18n'
import { DEFAULT_SETTINGS, FONT_SIZE, type Settings, THEMES, WIDTHS } from '../../shared'

export interface SettingsPanel {
  open(): void
  close(): void
  isOpen(): boolean
  /** 지금 설정값을 화면에 맞춘다. */
  set(settings: Settings): void
  /** 언어가 바뀐 뒤 문구를 다시 그린다. */
  setTranslate(t: Translate): void
}

interface Options {
  root: HTMLElement
  onChange(patch: Partial<Settings>): void
  onClose(): void
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text) node.textContent = text
  return node
}

export function createSettings(options: Options): SettingsPanel {
  const { root } = options
  let t: Translate = (key) => key
  let settings: Settings = { ...DEFAULT_SETTINGS }

  let theme: HTMLSelectElement
  let size: HTMLInputElement
  let sizeLabel: HTMLElement
  let width: HTMLSelectElement
  let language: HTMLSelectElement

  const select = (items: [value: string, label: string][], onPick: (value: string) => void): HTMLSelectElement => {
    const node = el('select')
    for (const [value, label] of items) {
      const option = el('option', '', label)
      option.value = value
      node.append(option)
    }
    node.addEventListener('change', () => onPick(node.value))
    return node
  }

  const row = (label: TextKey, ...controls: HTMLElement[]): HTMLElement => {
    const node = el('label', 'settings-row')
    node.append(el('span', 'settings-label', t(label)), ...controls)
    return node
  }

  /** 값을 화면에 맞춘다. 화면을 새로 만들지 않으므로 끌고 있던 조절 막대가 끊기지 않는다. */
  function fill(): void {
    theme.value = settings.theme
    size.value = String(settings.fontSize)
    sizeLabel.textContent = `${settings.fontSize}px`
    width.value = String(settings.width)
    language.value = settings.language
  }

  function build(): void {
    theme = select(
      THEMES.map((value) => [value, t(`theme.${value}` as TextKey)]),
      (value) => options.onChange({ theme: value as Settings['theme'] })
    )

    size = el('input')
    size.type = 'range'
    size.min = String(FONT_SIZE.min)
    size.max = String(FONT_SIZE.max)
    size.step = '1'
    sizeLabel = el('span', 'settings-value')
    size.addEventListener('input', () => options.onChange({ fontSize: Number(size.value) }))

    width = select(
      [['auto', t('settings.widthAuto')], ...WIDTHS.map((px): [string, string] => [String(px), `${px}px`])],
      (value) => options.onChange({ width: value === 'auto' ? 'auto' : Number(value) })
    )

    language = select(
      [
        ['system', t('settings.languageSystem')],
        ['ko', t('lang.ko')],
        ['en', t('lang.en')]
      ],
      (value) => options.onChange({ language: value as Settings['language'] })
    )

    const close = el('button', 'settings-close', '✕')
    close.title = t('settings.close')
    close.addEventListener('click', () => api.close())
    const head = el('div', 'settings-head')
    head.append(el('h2', '', t('settings.title')), close)

    const reset = el('button', 'settings-reset', t('settings.reset'))
    reset.addEventListener('click', () => options.onChange({ ...DEFAULT_SETTINGS }))

    const card = el('div', 'settings-card')
    card.append(
      head,
      row('settings.theme', theme),
      row('settings.fontSize', size, sizeLabel),
      row('settings.width', width),
      row('settings.language', language),
      reset
    )
    root.replaceChildren(card)
    fill()
  }

  // 바깥(어두운 바탕)을 누르거나 Esc 를 누르면 닫는다.
  root.addEventListener('mousedown', (e) => {
    if (e.target === root) api.close()
  })
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      api.close()
    }
  })

  const api: SettingsPanel = {
    open() {
      if (!root.hidden) return
      root.hidden = false
      theme.focus()
    },
    close() {
      if (root.hidden) return
      root.hidden = true
      options.onClose()
    },
    isOpen: () => !root.hidden,
    set(next) {
      settings = next
      fill()
    },
    setTranslate(next) {
      t = next
      const focused = root.contains(document.activeElement)
      build()
      // 언어를 바꾸면 화면을 새로 만들므로, 쓰던 자리로 초점을 돌려 둔다.
      if (focused) language.focus()
    }
  }
  build()
  return api
}
