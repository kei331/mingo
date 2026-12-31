// 평소 화면(WYSIWYG)의 찾기·바꾸기.
// 결과 표시는 브라우저의 "CSS 사용자 강조" 기능으로 한다. 문서 구조를 건드리지 않고 색만 입힌다.
import { TextSelection } from '@milkdown/kit/prose/state'
import type { EditorView } from '@milkdown/kit/prose/view'
import { foldCase, type Found } from './engine'

interface Match {
  from: number
  to: number
}

const registry = (): Map<string, Highlight> => CSS.highlights as unknown as Map<string, Highlight>

export interface ProseFind {
  findAll(query: string, matchCase: boolean): Found
  showMatch(index: number, select: boolean): void
  matchTop(index: number): number | null
  replaceMatch(index: number, text: string): void
  replaceAll(text: string): number
  clearFind(): void
}

export function createProseFind(getView: () => EditorView | undefined): ProseFind {
  let matches: Match[] = []
  let current = -1

  const rangeOf = (view: EditorView, m: Match): Range | null => {
    try {
      const a = view.domAtPos(m.from, 1)
      const b = view.domAtPos(m.to, -1)
      const range = document.createRange()
      range.setStart(a.node, a.offset)
      range.setEnd(b.node, b.offset)
      return range.collapsed ? null : range
    } catch {
      return null
    }
  }

  const paint = (): void => {
    registry().delete('find-hit')
    registry().delete('find-current')
    const view = getView()
    if (!view || matches.length === 0) return
    const hits = new Highlight()
    const now = new Highlight()
    matches.forEach((m, i) => {
      const range = rangeOf(view, m)
      if (range) (i === current ? now : hits).add(range)
    })
    registry().set('find-hit', hits)
    registry().set('find-current', now)
  }

  return {
    findAll(query, matchCase) {
      matches = []
      current = -1
      const view = getView()
      if (!view || query === '') {
        paint()
        return { count: 0, nearest: -1 }
      }
      const needle = matchCase ? query : foldCase(query)
      view.state.doc.descendants((node, pos) => {
        if (!node.isTextblock) return true
        // 구성도는 그림으로만 보이므로 그 코드 안은 찾지 않는다.
        if (node.type.name === 'code_block' && node.attrs['language'] === 'mermaid') return false
        // 문단 안의 글자를 이어 붙이고, 글자마다 문서 위치를 적어 둔다.
        let text = ''
        const at: number[] = []
        node.forEach((child, offset) => {
          if (child.isText && child.text) {
            for (let k = 0; k < child.text.length; k++) at.push(pos + 1 + offset + k)
            text += child.text
          } else {
            at.push(pos + 1 + offset)
            text += '￼'
          }
        })
        const hay = matchCase ? text : foldCase(text)
        for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) {
          matches.push({ from: at[i], to: at[i + needle.length - 1] + 1 })
        }
        return false
      })
      const cursor = view.state.selection.from
      const after = matches.findIndex((m) => m.from >= cursor)
      paint()
      return { count: matches.length, nearest: matches.length === 0 ? -1 : after < 0 ? 0 : after }
    },
    showMatch(index, select) {
      current = index
      const view = getView()
      const m = matches[index]
      if (view && m && select) {
        try {
          view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, m.from, m.to)))
        } catch {
          // 선택할 수 없는 위치면 표시만 한다.
        }
      }
      paint()
    },
    matchTop(index) {
      const view = getView()
      const m = matches[index]
      if (!view || !m) return null
      try {
        return view.coordsAtPos(m.from).top
      } catch {
        return null
      }
    },
    replaceMatch(index, text) {
      const view = getView()
      const m = matches[index]
      if (!view || !m) return
      view.dispatch(text === '' ? view.state.tr.delete(m.from, m.to) : view.state.tr.insertText(text, m.from, m.to))
    },
    replaceAll(text) {
      const view = getView()
      if (!view || matches.length === 0) return 0
      // 뒤에서부터 바꿔야 앞쪽 위치가 밀리지 않는다. 한 번에 묶어서 실행 취소도 한 번이면 된다.
      let tr = view.state.tr
      for (let i = matches.length - 1; i >= 0; i--) {
        const m = matches[i]
        tr = text === '' ? tr.delete(m.from, m.to) : tr.insertText(text, m.from, m.to)
      }
      view.dispatch(tr)
      return matches.length
    },
    clearFind() {
      matches = []
      current = -1
      paint()
    }
  }
}
