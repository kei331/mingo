// 저장 왕복 시험: 예제 문서를 편집기로 열어
// (1) 그대로 내보낸 결과와 (2) 제목에 글자 하나를 붙여 내보낸 결과를 모은다.
// 파일은 읽기만 하고, 결과는 main 이 reports/ 에 따로 쓴다.
import type { RoundtripResult } from '../../shared'
import { createEditor } from './editor'

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

export async function runRoundtrip(host: HTMLElement): Promise<void> {
  const files = await window.api.listFixtures()
  const results: RoundtripResult[] = []
  for (const file of files) {
    for (const mode of ['noedit', 'edit'] as const) {
      const result: RoundtripResult = { file: file.path, mode }
      try {
        const editor = await createEditor(host, file.text, () => {})
        if (mode === 'edit' && !editor.appendToFirstHeading('X')) {
          throw new Error('제목이 없어 수정하지 못함')
        }
        await wait(50)
        result.output = editor.getText()
        await editor.destroy()
      } catch (e) {
        result.error = e instanceof Error ? e.message : String(e)
        host.replaceChildren()
      }
      results.push(result)
    }
  }
  await window.api.writeReport(results)
}
