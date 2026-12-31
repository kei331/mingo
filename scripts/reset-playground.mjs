// samples/ 의 예제 문서(와 있으면 fixtures/ 의 개인 문서)를 playground/ 로 다시 복사한다.
// 앱에서 손으로 고쳐 보는 대상은 playground/ 뿐이다.
import { cpSync, existsSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const to = join(root, 'playground')

mkdirSync(to, { recursive: true })
for (const name of readdirSync(to)) {
  if (name.endsWith('.md')) unlinkSync(join(to, name))
}
let n = 0
for (const from of [join(root, 'samples'), join(root, 'fixtures')]) {
  if (!existsSync(from)) continue
  for (const name of readdirSync(from)) {
    if (!name.endsWith('.md')) continue
    cpSync(join(from, name), join(to, name))
    n++
  }
}
console.log(`playground/ 에 ${n}개 파일을 복사했습니다.`)
