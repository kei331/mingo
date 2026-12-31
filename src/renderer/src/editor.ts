// 평소 화면: WYSIWYG 편집기 (Milkdown). md 를 문서 구조로 바꿔 들고 있다가, 저장할 때 md 로 다시 써 낸다.
// preserveSource 를 켜서, 고치지 않은 블록은 원문 글자 그대로 돌려받는다.
import { Crepe } from '@milkdown/crepe'
import '@milkdown/crepe/theme/common/style.css'
import '@milkdown/crepe/theme/frame.css'
import { editorViewCtx } from '@milkdown/kit/core'
import type { ViewMode } from '../../shared'
import type { Engine } from './engine'
import { renderMermaid } from './mermaid'
import { createProseFind } from './proseFind'
import { syntaxHighlighting } from '@codemirror/language'
import { codeColors, createSourceEditor, type SourceEditor } from './sourceEditor'

/** 화면에 그려 둔 구성도 하나. 테마가 바뀌면 같은 코드로 다시 그려 넣는다. */
interface Preview {
  code: string
  apply(html: string): void
}

const diagramHtml = async (code: string): Promise<string> => {
  const r = await renderMermaid(code)
  return r.svg ?? `<pre class="mermaid-error">mermaid: ${escapeHtml(r.error ?? '')}</pre>`
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

async function createCrepe(host: HTMLElement, text: string, onChange: () => void, previews: Preview[]): Promise<Crepe> {
  const crepe = new Crepe({
    root: host,
    defaultValue: text,
    preserveSource: true,
    features: {
      // 지원하지 않기로 한 기능은 끈다. 수식 기능은 본문의 $ 기호를 건드릴 수 있다.
      [Crepe.Feature.Latex]: false,
      [Crepe.Feature.Placeholder]: false,
      [Crepe.Feature.TopBar]: false,
      [Crepe.Feature.AI]: false
    },
    featureConfigs: {
      [Crepe.Feature.CodeMirror]: {
        previewOnlyByDefault: true,
        previewLabel: 'mermaid',
        // 코드 색은 소스 코드 모드와 같은 것을 쓴다. 색이 CSS 변수라서 테마를 따라 바뀐다.
        theme: syntaxHighlighting(codeColors),
        renderPreview(language, content, applyPreview) {
          if (language !== 'mermaid') return null
          // Milkdown 은 넘겨받은 내용을 자체 검사 후 .preview 상자에 넣는다.
          // 그래서 상자째가 아니라 SVG 문자열을 넘기고, 모양은 style.css 의 .preview 규칙으로 맞춘다.
          previews.push({ code: content, apply: applyPreview })
          void diagramHtml(content).then(applyPreview)
          return undefined
        }
      }
    }
  })
  await crepe.create()
  crepe.on((listener) => {
    listener.markdownUpdated(() => onChange())
  })
  return crepe
}

export async function createEditor(host: HTMLElement, text: string, onChange: () => void): Promise<Engine> {
  // Milkdown 은 줄바꿈을 LF 로만 다룬다. 원본이 CRLF 면 내보낼 때 되돌린다.
  let crlf = text.includes('\r\n')
  const toLf = (s: string): string => s.replace(/\r\n/g, '\n')
  const fromLf = (s: string): string => (crlf ? s.replace(/\n/g, '\r\n') : s)

  const previews: Preview[] = []
  let crepe: Crepe | null = await createCrepe(host, toLf(text), onChange, previews)
  // 소스 코드 모드일 때만 쓰는 원문 편집기.
  let source: SourceEditor | null = null
  let mode: ViewMode = 'normal'
  host.classList.add('wysiwyg')

  const prose = () => crepe?.editor.action((ctx) => ctx.get(editorViewCtx))
  const proseFind = createProseFind(prose)
  const headingEls = (): HTMLElement[] => {
    const dom = prose()?.dom
    return dom ? [...dom.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6')] : []
  }

  return {
    async setMode(next: ViewMode) {
      if (next === mode) return
      const wasSource = mode === 'source'
      mode = next
      proseFind.clearFind()
      if (next === 'source') {
        const markdown = crepe ? fromLf(crepe.getMarkdown()) : ''
        await crepe?.destroy()
        crepe = null
        host.replaceChildren()
        host.classList.remove('wysiwyg')
        previews.length = 0
        source = await createSourceEditor(host, markdown, onChange)
        return
      }
      if (wasSource && source) {
        const markdown = source.getText()
        await source.destroy()
        source = null
        host.replaceChildren()
        host.classList.add('wysiwyg')
        crlf = markdown.includes('\r\n')
        crepe = await createCrepe(host, toLf(markdown), onChange, previews)
      }
      crepe?.setReadonly(next === 'readonly')
    },
    getText: () => (source ? source.getText() : crepe ? fromLf(crepe.getMarkdown()) : ''),
    setText(next) {
      if (source) {
        source.setText(next)
        return
      }
      crlf = next.includes('\r\n')
      crepe?.setMarkdown(toLf(next))
    },
    isComposing: () => (source ? source.isComposing() : (prose()?.composing ?? false)),
    appendToFirstHeading(extra) {
      const view = prose()
      if (!view) return source ? source.appendToFirstHeading(extra) : false
      let at = -1
      view.state.doc.descendants((node, pos) => {
        if (at < 0 && node.type.name === 'heading') at = pos + node.nodeSize - 1
        return at < 0
      })
      if (at < 0) return false
      view.dispatch(view.state.tr.insertText(extra, at))
      return true
    },
    focus() {
      if (source) source.focus()
      else prose()?.focus()
    },
    headings: () =>
      source
        ? source.headings()
        : headingEls().map((el) => ({ level: Number(el.tagName.slice(1)), text: el.textContent ?? '' })),
    headingTops: () => (source ? source.headingTops() : headingEls().map((el) => el.getBoundingClientRect().top)),
    findAll: (query, matchCase) => (source ?? proseFind).findAll(query, matchCase),
    showMatch: (index, select) => (source ?? proseFind).showMatch(index, select),
    matchTop: (index) => (source ?? proseFind).matchTop(index),
    replaceMatch: (index, text) => (source ?? proseFind).replaceMatch(index, text),
    replaceAll: (text) => (source ?? proseFind).replaceAll(text),
    clearFind: () => (source ?? proseFind).clearFind(),
    redrawDiagrams() {
      // 같은 구성도를 고치면 기록이 여러 개 남는다. 순서대로 하나씩 넣어야 마지막 내용이 남는다.
      const list = [...previews]
      void (async () => {
        for (const preview of list) preview.apply(await diagramHtml(preview.code))
      })()
    },
    async destroy() {
      proseFind.clearFind()
      await source?.destroy()
      await crepe?.destroy()
      host.classList.remove('wysiwyg')
      host.replaceChildren()
    }
  }
}
