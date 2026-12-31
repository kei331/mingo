import mermaid from 'mermaid'
import type { ShownTheme } from '../../shared'

// 구성도가 잘리거나 겹치는 주된 원인은, mermaid가 글자 크기를 잰 곳과
// 실제로 그려지는 곳의 글꼴·줄 간격이 다른 것이다.
// 그래서 body 와 구성도 상자(.preview)의 글꼴·줄 간격을 style.css 에서 똑같이 맞춰 둔다.
const DIAGRAM_FONT =
  '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", "Segoe UI", sans-serif'

// 앱 테마마다 쓰는 mermaid 테마. 세피아는 바탕색과 부딪히지 않는 무채색 테마를 쓴다.
const DIAGRAM_THEME = { light: 'default', dark: 'dark', sepia: 'neutral' } as const
let theme: ShownTheme = 'light'

function configure(): void {
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: DIAGRAM_THEME[theme],
    fontFamily: DIAGRAM_FONT,
    flowchart: { useMaxWidth: true, htmlLabels: true },
    sequence: { useMaxWidth: true },
    gantt: { useMaxWidth: true }
  })
}
configure()

/** 구성도 색을 앱 테마에 맞춘다. 이미 그려진 구성도는 편집기가 다시 그린다 (Engine.redrawDiagrams). */
export function setDiagramTheme(next: ShownTheme): void {
  if (next === theme) return
  theme = next
  configure()
}

export interface Rendered {
  svg?: string
  error?: string
}

const cache = new Map<string, Promise<Rendered>>()
let seq = 0

// 같은 코드는 한 번만 그린다. 커서를 움직일 때마다 다시 그리면 깜빡인다.
export function renderMermaid(code: string): Promise<Rendered> {
  // 같은 코드라도 테마가 다르면 색이 다르므로 따로 기억한다.
  const key = `${theme}\n${code}`
  const hit = cache.get(key)
  if (hit) return hit
  const id = `mmd-${seq++}`
  const job = mermaid
    .render(id, code)
    .then(({ svg }): Rendered => ({ svg }))
    .catch((e): Rendered => ({ error: e instanceof Error ? e.message : String(e) }))
    .finally(() => {
      // 오류가 나면 mermaid 가 body 에 남기는 임시 요소를 치운다.
      document.getElementById(id)?.remove()
      document.getElementById(`d${id}`)?.remove()
    })
  cache.set(key, job)
  return job
}
