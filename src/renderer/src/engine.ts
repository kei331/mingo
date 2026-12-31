import type { ViewMode } from '../../shared'

export interface Heading {
  level: number
  text: string
}

export interface Found {
  count: number
  /** 커서 위치에서 가장 가까운(같거나 뒤에 있는) 결과의 번호. 결과가 없으면 -1 */
  nearest: number
}

// 화면(main.ts)이 편집기에 시키는 일
export interface Engine {
  /** 보기 모드를 바꾼다: 기본 / 소스 코드 / 읽기 전용 */
  setMode(mode: ViewMode): Promise<void>
  /** 지금 내용을 md 원문으로 돌려준다. 저장할 때 쓴다. */
  getText(): string
  /** 내용을 통째로 바꾼다. 파일이 바깥에서 바뀌었을 때 쓴다. */
  setText(text: string): void
  /** 한글처럼 조합 중인 글자가 있는지. 조합 중에는 저장하지 않는다. */
  isComposing(): boolean
  /** 시험용: 첫 제목 끝에 글자를 붙인다. 제목이 없으면 false. */
  appendToFirstHeading(text: string): boolean
  focus(): void
  destroy(): Promise<void>

  // ---- 목차 ----
  /** 문서의 제목들. 문서에 나오는 순서대로. */
  headings(): Heading[]
  /** 각 제목의 세로 위치(px, 창 기준). headings() 와 순서가 같다. */
  headingTops(): number[]

  // ---- 찾기·바꾸기 ----
  /** 찾을 말을 정하고 결과를 표시한다. */
  findAll(query: string, matchCase: boolean): Found
  /** index 번째 결과를 "지금 결과" 로 표시한다. select 가 true 면 커서도 그곳으로 옮긴다. */
  showMatch(index: number, select: boolean): void
  /** index 번째 결과의 세로 위치(px, 창 기준). 알 수 없으면 null */
  matchTop(index: number): number | null
  replaceMatch(index: number, text: string): void
  /** 모든 결과를 바꾸고, 바꾼 개수를 돌려준다. */
  replaceAll(text: string): number
  clearFind(): void

  /** 테마가 바뀌었을 때 구성도를 새 색으로 다시 그린다. */
  redrawDiagrams(): void
}

/** 대소문자를 가리지 않고 찾을 때 쓰는 비교용 글자열. 길이가 달라지는 글자가 있으면 원문을 그대로 쓴다. */
export function foldCase(text: string): string {
  const lower = text.toLowerCase()
  return lower.length === text.length ? lower : text
}
