// 소스 코드 모드에서 쓰는 원문 편집기 (CodeMirror).
// md 원문을 그대로 들고 있다가 그대로 내보내므로, 고치지 않은 곳은 바뀌지 않는다.
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { ensureSyntaxTree, HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import { EditorSelection, EditorState, RangeSetBuilder, StateEffect, StateField, Text } from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  EditorView,
  GutterMarker,
  gutterLineClass,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers
} from '@codemirror/view'
import { tags as t } from '@lezer/highlight'
import { type Engine, foldCase, type Heading } from './engine'

/** 보기 모드는 바깥(editor.ts)에서 바꾸므로 여기에는 없다. */
export type SourceEditor = Omit<Engine, 'setMode' | 'redrawDiagrams'>

// 색은 style.css 의 테마별 변수에서 가져온다. 테마를 바꾸면 따로 손대지 않아도 따라 바뀐다.

// 코드 블록 안의 코드 색. 평소 화면의 코드 블록도 같은 색을 쓴다 (editor.ts).
export const codeColors = HighlightStyle.define([
  { tag: [t.keyword, t.modifier, t.operatorKeyword], color: 'var(--tok-keyword)' },
  { tag: [t.string, t.special(t.string)], color: 'var(--tok-string)' },
  { tag: [t.comment, t.lineComment, t.blockComment], color: 'var(--tok-comment)', fontStyle: 'italic' },
  { tag: [t.number, t.bool, t.null, t.atom], color: 'var(--tok-number)' },
  { tag: [t.typeName, t.className, t.namespace], color: 'var(--tok-type)' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: 'var(--tok-function)' },
  { tag: [t.propertyName, t.attributeName], color: 'var(--tok-property)' },
  { tag: [t.tagName], color: 'var(--tok-property)' }
])

// 원문의 제목, 강조, 코드, 링크를 색으로 구분한다.
const markdownColors = HighlightStyle.define([
  { tag: t.heading1, color: 'var(--src-heading)', fontWeight: '700', fontSize: '1.7em' },
  { tag: t.heading2, color: 'var(--src-heading)', fontWeight: '700', fontSize: '1.35em' },
  { tag: [t.heading3, t.heading4, t.heading5, t.heading6], color: 'var(--src-heading)', fontWeight: '700', fontSize: '1.1em' },
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: t.monospace, color: 'var(--src-code)', fontFamily: 'var(--mono)', fontSize: '0.92em' },
  { tag: t.link, textDecoration: 'underline', textUnderlineOffset: '3px' },
  { tag: t.url, color: 'var(--src-url)', textDecoration: 'underline' },
  { tag: t.quote, color: 'var(--src-quote)' },
  { tag: t.labelName, color: 'var(--src-code)', fontFamily: 'var(--mono)' },
  { tag: t.contentSeparator, color: 'var(--src-heading)' }
])

// 줄 번호는 1, 10, 20, … 과 커서가 있는 줄에만 보여준다.
class ShownNumber extends GutterMarker {
  elementClass = 'md-ln-show'
}
const shownNumber = new ShownNumber()
const sparseNumbers = gutterLineClass.compute(['doc'], (state) => {
  const builder = new RangeSetBuilder<GutterMarker>()
  for (let n = 1; n <= state.doc.lines; n = n === 1 ? 10 : n + 10) {
    const at = state.doc.line(n).from
    builder.add(at, at, shownNumber)
  }
  return builder.finish()
})

// 찾기 결과 표시
interface Match {
  from: number
  to: number
}
const setFound = StateEffect.define<{ matches: Match[]; current: number }>()
const hitMark = Decoration.mark({ class: 'find-hit' })
const currentMark = Decoration.mark({ class: 'find-current' })
const found = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setFound)) {
        const { matches, current } = effect.value
        return Decoration.set(matches.map((m, i) => (i === current ? currentMark : hitMark).range(m.from, m.to)))
      }
    }
    return tr.docChanged ? value.map(tr.changes) : value
  },
  provide: (field) => EditorView.decorations.from(field)
})

export async function createSourceEditor(
  host: HTMLElement,
  text: string,
  onChange: () => void
): Promise<SourceEditor> {
  const view = new EditorView({
    parent: host,
    state: EditorState.create({
      doc: text,
      extensions: [
        // 원본의 줄바꿈 방식(LF/CRLF)을 그대로 지킨다.
        EditorState.lineSeparator.of(text.includes('\r\n') ? '\r\n' : '\n'),
        history(),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        markdown({ base: markdownLanguage, codeLanguages: languages }),
        syntaxHighlighting(codeColors),
        syntaxHighlighting(markdownColors),
        lineNumbers(),
        sparseNumbers,
        highlightActiveLine(),
        highlightActiveLineGutter(),
        found,
        EditorView.lineWrapping,
        EditorView.updateListener.of((u) => {
          if (u.docChanged) onChange()
        })
      ]
    })
  })
  host.classList.add('source-editor')

  let matches: Match[] = []
  const headingNodes = (): { level: number; from: number; to: number }[] => {
    const list: { level: number; from: number; to: number }[] = []
    const tree = ensureSyntaxTree(view.state, view.state.doc.length, 300) ?? syntaxTree(view.state)
    tree.iterate({
      enter(node) {
        const m = /^ATXHeading(\d)$/.exec(node.name)
        if (m) list.push({ level: Number(m[1]), from: node.from, to: node.to })
      }
    })
    return list
  }

  return {
    getText: () => view.state.sliceDoc(),
    setText(next) {
      // 달라진 가운데 부분만 바꿔서 커서와 화면 위치가 되도록 그대로 남게 한다.
      const cur = view.state.doc.toString()
      const want = next.split(/\r\n|\n/).join('\n')
      if (cur === want) return
      const max = Math.min(cur.length, want.length)
      let head = 0
      while (head < max && cur.charCodeAt(head) === want.charCodeAt(head)) head++
      let tail = 0
      while (
        tail < max - head &&
        cur.charCodeAt(cur.length - 1 - tail) === want.charCodeAt(want.length - 1 - tail)
      ) {
        tail++
      }
      const insert = Text.of(want.slice(head, want.length - tail).split('\n'))
      view.dispatch({ changes: { from: head, to: cur.length - tail, insert } })
    },
    isComposing: () => view.composing,
    appendToFirstHeading(extra) {
      let at = -1
      syntaxTree(view.state).iterate({
        enter(node) {
          if (at < 0 && /^ATXHeading\d$/.test(node.name)) at = node.to
          return at < 0
        }
      })
      if (at < 0) return false
      view.dispatch({ changes: { from: at, insert: extra } })
      return true
    },
    focus: () => view.focus(),
    headings: (): Heading[] =>
      headingNodes().map((h) => ({
        level: h.level,
        text: view.state
          .sliceDoc(h.from, h.to)
          .replace(/^#+\s*/, '')
          .replace(/\s+#+\s*$/, '')
      })),
    headingTops: () => headingNodes().map((h) => view.documentTop + view.lineBlockAt(h.from).top),
    findAll(query, matchCase) {
      matches = []
      if (query !== '') {
        const text = view.state.doc.toString()
        const hay = matchCase ? text : foldCase(text)
        const needle = matchCase ? query : foldCase(query)
        for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) {
          matches.push({ from: i, to: i + needle.length })
        }
      }
      view.dispatch({ effects: setFound.of({ matches, current: -1 }) })
      const cursor = view.state.selection.main.from
      const after = matches.findIndex((m) => m.from >= cursor)
      return { count: matches.length, nearest: matches.length === 0 ? -1 : after < 0 ? 0 : after }
    },
    showMatch(index, select) {
      const m = matches[index]
      view.dispatch({
        effects: setFound.of({ matches, current: index }),
        selection: m && select ? EditorSelection.range(m.from, m.to) : undefined
      })
    },
    matchTop(index) {
      const m = matches[index]
      if (!m) return null
      return view.coordsAtPos(m.from)?.top ?? view.documentTop + view.lineBlockAt(m.from).top
    },
    replaceMatch(index, text) {
      const m = matches[index]
      if (m) view.dispatch({ changes: { from: m.from, to: m.to, insert: text } })
    },
    replaceAll(text) {
      if (matches.length === 0) return 0
      view.dispatch({ changes: matches.map((m) => ({ from: m.from, to: m.to, insert: text })) })
      return matches.length
    },
    clearFind() {
      matches = []
      view.dispatch({ effects: setFound.of({ matches, current: -1 }) })
    },
    async destroy() {
      view.destroy()
      host.classList.remove('source-editor')
    }
  }
}
