// 자동 시험. 평소 실행에서는 쓰이지 않는다.
//   --roundtrip : samples/ 의 예제 문서(와 있으면 fixtures/ 의 개인 문서)를 열어 내보낸 결과를 원본과 비교한다.
//   --selftest  : 자동 저장, 외부 변경 반영, 충돌, 모드 전환을 실제 창에서 확인한다.
//   --shot      : 화면을 캡처한다.
// 원본 문서는 건드리지 않는다. samples/ 와 fixtures/ 는 읽기만 하고, 쓰는 곳은 reports/ 뿐이다.
// fixtures/ 는 저장소에 넣지 않는 개인 문서 폴더로, 없어도 된다.
import { app, type BrowserWindow, ipcMain, Menu, nativeTheme } from 'electron'
import { diffLines } from 'diff'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { DEFAULT_SETTINGS, type DocFile, type RoundtripResult } from '../shared'
import { saveDoc } from './files'
import { loadSettings, updateSettings } from './settings'

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

function changed(before: string, after: string): { removed: number; added: number } {
  let removed = 0
  let added = 0
  for (const part of diffLines(before, after)) {
    if (part.removed) removed += part.count ?? 0
    if (part.added) added += part.count ?? 0
  }
  return { removed, added }
}

export function registerTestIpc(root: string): void {
  ipcMain.handle('fixtures:list', (): DocFile[] =>
    [join(root, 'samples'), join(root, 'fixtures')]
      .filter((folder) => existsSync(folder))
      .flatMap((folder) =>
        readdirSync(folder)
          .filter((name) => name.endsWith('.md'))
          .sort()
          .map((name) => ({ path: join(folder, name), text: readFileSync(join(folder, name), 'utf8') }))
      )
  )

  ipcMain.handle('report:write', (_e, results: RoundtripResult[]) => {
    const out = join(root, 'reports', 'roundtrip')
    const lines = ['# 저장 왕복 시험', '', '| 문서 | 그대로 내보냄 | 한 줄 고치고 내보냄 |', '|---|---|---|']
    const cell = new Map<string, string>()
    let bad = 0
    for (const r of results) {
      const name = basename(r.file)
      const original = readFileSync(r.file, 'utf8')
      const dir = join(out, r.mode)
      mkdirSync(dir, { recursive: true })
      let text: string
      if (r.output === undefined) {
        text = `오류: ${r.error}`
        bad++
      } else {
        writeFileSync(join(dir, name), r.output, 'utf8')
        const d = changed(original, r.output)
        // 고친 블록 바로 뒤에 빈 줄 하나가 더해질 수 있다 (제목과 다음 줄이 붙어 있던 경우).
        const ok =
          r.mode === 'noedit'
            ? d.removed === 0 && d.added === 0
            : d.removed === 1 && d.added >= 1 && d.added <= 2
        if (!ok) bad++
        text = d.removed === 0 && d.added === 0 ? '동일' : `-${d.removed} / +${d.added}`
        if (!ok) text += ' ⚠'
      }
      cell.set(`${name}|${r.mode}`, text)
    }
    const names = [...new Set(results.map((r) => basename(r.file)))]
    for (const name of names) {
      lines.push(`| ${name} | ${cell.get(`${name}|noedit`)} | ${cell.get(`${name}|edit`)} |`)
    }
    lines.push('', `기대와 다른 칸: ${bad}개 (기대: 그대로 내보내면 동일, 한 줄 고치면 -1 / +1. 빈 줄 하나가 더해진 -1 / +2 까지 허용)`)
    writeFileSync(join(root, 'reports', 'roundtrip.md'), lines.join('\n') + '\n', 'utf8')
    console.log(lines.join('\n'))
    setTimeout(() => app.exit(bad === 0 ? 0 : 1), 100)
  })
}

// ---- selftest ----

interface Snapshot {
  text: string
  dirty: boolean
  banner: 'conflict' | 'gone' | null
  mode: string
}

export async function runSelftest(root: string, win: BrowserWindow): Promise<void> {
  const dir = join(root, 'reports', 'selftest')
  mkdirSync(dir, { recursive: true })
  const js = <T>(code: string): Promise<T> => win.webContents.executeJavaScript(code, true) as Promise<T>
  const snap = (): Promise<Snapshot> => js<Snapshot>('window.__test.snapshot()')
  const call = (code: string): Promise<unknown> => js(`Promise.resolve(window.__test.${code}).then(() => null)`)
  const read = (p: string): string => readFileSync(p, 'utf8')

  let failed = 0
  const check = (name: string, ok: boolean, detail = ''): void => {
    if (!ok) failed++
    console.log(`${ok ? '통과' : '실패'}  ${name}${ok || !detail ? '' : `  → ${detail}`}`)
  }
  /** 시험용 파일을 samples 에서 새로 복사해 온다. */
  const fresh = (name: string, as: string): string => {
    const target = join(dir, as)
    copyFileSync(join(root, 'samples', name), target)
    return target
  }

  try {
    // 지난 시험이 남긴 설정에 기대지 않게 기본값에서 시작한다.
    updateSettings({ ...DEFAULT_SETTINGS })
    await wait(500)
    {
      const tag = '[문서]'
      const file = fresh('guide.md', 'doc.md')
      const original = read(file)
      await call(`open(${JSON.stringify(file)})`)
      await wait(1800)

      let s = await snap()
      check(`${tag} 열기만 하면 수정됨으로 보지 않는다`, !s.dirty && s.text === original)
      check(`${tag} 열기만 하면 파일이 바뀌지 않는다`, read(file) === original)

      // 자동 저장
      await call(`insert('가')`)
      await wait(400)
      check(`${tag} 입력 직후에는 아직 저장하지 않는다`, read(file) === original)
      await wait(2000)
      let d = changed(original, read(file))
      check(`${tag} 입력이 멈추면 자동 저장하고, 고친 줄만 바뀐다`, d.removed === 1 && d.added === 1, `-${d.removed} / +${d.added}`)
      s = await snap()
      check(`${tag} 저장 뒤에는 수정됨이 아니다`, !s.dirty)

      // 외부 변경 자동 반영
      const outside = read(file) + '\n바깥에서 붙인 줄\n'
      writeFileSync(file, outside, 'utf8')
      await wait(1200)
      s = await snap()
      check(`${tag} 바깥에서 바뀐 내용을 자동으로 보여준다`, s.text === outside && !s.dirty && s.banner === null)
      await wait(1500)
      check(`${tag} 자동 반영 뒤 파일을 다시 쓰지 않는다`, read(file) === outside)

      // 다른 프로그램이 "새 파일 쓰고 바꿔치기" 로 저장한 경우
      const swapped = outside + '바꿔치기로 붙인 줄\n'
      saveDoc(file, swapped, null)
      await wait(1200)
      s = await snap()
      check(`${tag} 바꿔치기 방식의 외부 저장도 알아챈다`, s.text === swapped)

      // 충돌: 내 수정이 있는데 바깥에서도 바뀜 → 디스크 내용 불러오기
      await call(`insert('나')`)
      const theirs = swapped + '충돌 시험 줄\n'
      writeFileSync(file, theirs, 'utf8')
      await wait(2500)
      s = await snap()
      check(`${tag} 충돌하면 배너를 띄운다`, s.banner === 'conflict')
      check(`${tag} 충돌 중에는 바깥 내용을 덮어쓰지 않는다`, read(file) === theirs)
      await call(`action('theirs')`)
      await wait(500)
      s = await snap()
      check(`${tag} "디스크 내용 불러오기" 를 고르면 디스크 내용이 된다`, s.text === theirs && s.banner === null)

      // 충돌 → 내 수정 유지
      await call(`insert('다')`)
      const theirs2 = theirs + '두 번째 충돌 줄\n'
      writeFileSync(file, theirs2, 'utf8')
      await wait(2500)
      s = await snap()
      const mine = s.text
      check(`${tag} 두 번째 충돌도 배너를 띄운다`, s.banner === 'conflict' && read(file) === theirs2)
      await call(`action('mine')`)
      await wait(800)
      check(`${tag} "내 수정 유지" 를 고르면 내 내용이 저장된다`, read(file) === mine && mine.includes('다'))

      // 소스 코드 모드에서 고쳐도 자동 저장되고, 고친 줄만 바뀐다
      await call(`mode('source')`)
      await call(`insert('라')`)
      await wait(2200)
      d = changed(mine, read(file))
      check(`${tag} 소스 코드 모드에서 고쳐도 고친 줄만 저장된다`, d.removed === 1 && d.added === 1, `-${d.removed} / +${d.added}`)
      await call(`mode('source')`)
      await wait(1800)
      s = await snap()
      check(`${tag} 기본 모드로 돌아와도 파일이 그대로다`, read(file) === s.text && s.text.includes('라'))

      // 모드를 오가도 내용이 바뀌지 않는다
      const stable = read(file)
      await call(`mode('source')`)
      await call(`mode('source')`)
      await call(`mode('readonly')`)
      await call(`mode('readonly')`)
      await wait(1800)
      s = await snap()
      check(`${tag} 모드를 오가도 내용과 파일이 그대로다`, s.text === stable && read(file) === stable && s.mode === 'normal')

      // 파일이 없어짐
      unlinkSync(file)
      await wait(1200)
      s = await snap()
      check(`${tag} 파일이 없어지면 배너를 띄우고 내용은 남긴다`, s.banner === 'gone' && s.text === stable)
      await call(`action('restore')`)
      await wait(500)
      check(`${tag} "다시 저장" 을 고르면 파일이 되살아난다`, existsSync(file) && read(file) === stable)
    }

    // 프론트매터가 있는 문서
    {
      const file = fresh('frontmatter.md', 'front.md')
      const original = read(file)
      await call(`open(${JSON.stringify(file)})`)
      await call(`insert('X')`)
      await wait(2500)
      const d = changed(original, read(file))
      const head = original.slice(0, original.indexOf('\n---', 3) + 4)
      check('프론트매터 문서: 고친 줄만 바뀌고 프론트매터는 그대로', d.removed === 1 && d.added <= 2 && read(file).startsWith(head), `-${d.removed} / +${d.added}`)
    }

    // ---- 2단계: 목차, 찾기·바꾸기, 파일 목록 ----
    {
      const file = fresh('guide.md', 'stage2.md')
      const original = read(file)
      await call(`open(${JSON.stringify(file)})`)
      await wait(1800)

      // 목차: 코드 블록 밖의 # 제목 줄 수와 같아야 한다.
      let inFence = false
      const expected = original.split('\n').filter((line) => {
        if (/^\s*(```|~~~)/.test(line)) inFence = !inFence
        return !inFence && /^#{1,6}\s/.test(line)
      })
      await call(`side('outline')`)
      await wait(500)
      const heads = await js<{ level: number; text: string }[]>('window.__test.headings()')
      check('[목차] 문서의 제목을 모두 보여준다', heads.length === expected.length && heads.length > 3, `${heads.length} / ${expected.length}`)
      let rows = await js<string[]>('window.__test.sideRows()')
      check('[목차] 사이드바에 제목이 나온다', rows.length === heads.length)
      const last = heads.length - 1
      await js(`window.__test.clickRow(${JSON.stringify(heads[last].text)})`)
      await wait(400)
      const offset = await js<number>(`window.__test.headingOffset(${last})`)
      const scrolled = await js<number>(`document.getElementById('scroll').scrollTop`)
      const atEnd = await js<boolean>(`(() => { const s = document.getElementById('scroll'); return s.scrollTop + s.clientHeight >= s.scrollHeight - 2 })()`)
      check('[목차] 제목을 누르면 그 위치로 간다', scrolled > 0 && ((offset >= 0 && offset < 40) || atEnd), `offset ${offset}, scrollTop ${scrolled}`)
      rows = await js<string[]>('window.__test.sideRows()')
      check('[목차] 지금 보고 있는 구간을 표시한다', rows.some((r) => r.startsWith('*')))

      // 소스 코드 모드에서도 같은 목차가 나온다.
      await call(`mode('source')`)
      await wait(600)
      const sourceHeads = await js<{ level: number; text: string }[]>('window.__test.headings()')
      check('[목차] 소스 코드 모드에서도 제목 수가 같다', sourceHeads.length === expected.length, `${sourceHeads.length}`)

      // 찾기: 소스 코드 모드에서는 원문에서 센 개수와 같아야 한다.
      const word = 'mingo'
      const inText = original.toLowerCase().split(word).length - 1
      let n = await js<number>(`window.__test.find(${JSON.stringify(word)})`)
      check('[찾기] 소스 코드 모드: 원문에 있는 개수만큼 찾는다', n === inText && n > 0, `${n} / ${inText}`)
      await call(`mode('source')`)
      await wait(1500)
      n = await js<number>(`window.__test.find(${JSON.stringify(word)})`)
      check('[찾기] 평소 화면에서도 찾는다', n > 0 && n <= inText, `${n}`)
      check('[찾기] 찾기만 해서는 문서가 바뀌지 않는다', !(await snap()).dirty && read(file) === original)

      // 바꾸기: 표식을 하나 넣고 그것만 바꾼다.
      await call(`insert('ZZQ')`)
      await wait(2200)
      const before = read(file)
      n = await js<number>(`window.__test.find('zzq')`)
      check('[찾기] 방금 넣은 글자를 대소문자 가리지 않고 찾는다', n === 1, `${n}`)
      const done = await js<number>(`window.__test.replaceAll('ZZR')`)
      await wait(2500)
      const d = changed(before, read(file))
      check('[바꾸기] 모두 바꾸기가 그 줄만 바꾸고 저장된다', done === 1 && d.removed === 1 && d.added === 1 && read(file).includes('ZZR') && !read(file).includes('ZZQ'), `-${d.removed} / +${d.added}`)
      await call(`closeFind()`)

      // 파일 목록
      const sub = join(dir, 'sub')
      const empty = join(dir, 'no-docs')
      mkdirSync(sub, { recursive: true })
      mkdirSync(empty, { recursive: true })
      writeFileSync(join(sub, 'inner.md'), '# 안쪽 문서\n', 'utf8')
      writeFileSync(join(empty, 'note.txt'), 'md 가 아님\n', 'utf8')
      await call(`side('files')`)
      await wait(1200)
      rows = await js<string[]>('window.__test.sideRows()')
      check('[파일 목록] 열린 파일의 폴더를 보여주고 지금 파일을 표시한다', rows.includes('*stage2'), rows.join(', '))
      check('[파일 목록] md 가 있는 하위 폴더만 보여준다', rows.includes('Dsub') && !rows.includes('Dno-docs'))
      writeFileSync(join(dir, 'added.md'), '# 새 문서\n', 'utf8')
      await wait(1200)
      rows = await js<string[]>('window.__test.sideRows()')
      check('[파일 목록] 새로 생긴 파일이 나타난다', rows.includes('added'))
      await js(`window.__test.clickRow('added')`)
      await wait(1500)
      const opened = await js<string | null>('window.__test.path()')
      check('[파일 목록] 파일을 누르면 그 문서가 열린다', opened === join(dir, 'added.md') && (await snap()).text === '# 새 문서\n')
      await js(`window.__test.clickRow('sub')`)
      await wait(300)
      rows = await js<string[]>('window.__test.sideRows()')
      check('[파일 목록] 폴더를 누르면 펼쳐진다', rows.includes('inner'))
      await call(`open(${JSON.stringify(file)})`)
      unlinkSync(join(dir, 'added.md'))
      await wait(1200)
      rows = await js<string[]>('window.__test.sideRows()')
      check('[파일 목록] 없어진 파일이 사라진다', !rows.includes('added'))
      unlinkSync(join(sub, 'inner.md'))
      unlinkSync(join(empty, 'note.txt'))
      rmdirSync(sub)
      rmdirSync(empty)
      await call(`side(null)`)
    }

    // ---- 3단계: 테마, 글자 크기, 본문 폭, 언어 ----
    {
      interface Look {
        theme: string
        lang: string
        background: string
        color: string
        fontSize: string
        width: string
        diagrams: number
        diagramFill: string
        sideTab: string
        settingsOpen: boolean
        settingsTitle: string
      }
      const look = (): Promise<Look> => js<Look>('window.__test.look()')
      const set = async (patch: object, ms = 700): Promise<Look> => {
        await call(`setSettings(${JSON.stringify(patch)})`)
        await wait(ms)
        return look()
      }
      const menuHas = (label: string): boolean => Menu.getApplicationMenu()?.items.some((item) => item.label === label) ?? false
      const themeChecked = (label: string): boolean =>
        Menu.getApplicationMenu()?.items.some((top) => top.submenu?.items.some((item) => item.type === 'radio' && item.label === label && item.checked)) ?? false

      const file = fresh('guide.md', 'stage3.md')
      const original = read(file)
      await call(`open(${JSON.stringify(file)})`)
      await wait(2500)

      let v = await set({ theme: 'light', language: 'ko' }, 1500)
      const light = v
      check('[테마] 라이트: 흰 바탕', v.theme === 'light' && v.background === 'rgb(255, 255, 255)', `${v.theme} ${v.background}`)

      v = await set({ theme: 'dark' }, 2500)
      check('[테마] 다크: 어두운 바탕에 밝은 글자', v.theme === 'dark' && v.background === 'rgb(34, 39, 46)' && v.color === 'rgb(208, 215, 222)', `${v.background} ${v.color}`)
      check('[테마] 구성도도 다시 그려져 색이 바뀐다', v.diagrams > 0 && v.diagrams === light.diagrams && v.diagramFill !== light.diagramFill, `${v.diagrams}개, ${light.diagramFill} → ${v.diagramFill}`)
      check('[테마] 메뉴의 테마 항목에 체크가 옮겨 간다', themeChecked('다크') && !themeChecked('라이트'))
      check('[테마] 테마를 바꿔도 문서가 바뀌지 않는다', !(await snap()).dirty && read(file) === original)
      check('[설정] 설정 파일에 저장되어 다시 읽어도 유지된다', loadSettings().theme === 'dark')

      await call(`mode('source')`)
      await wait(800)
      v = await look()
      check('[테마] 소스 코드 모드도 다크를 따른다', v.color === 'rgb(208, 215, 222)', v.color)
      await call(`mode('source')`)
      await wait(2000)

      v = await set({ theme: 'sepia' }, 1500)
      check('[테마] 세피아: 누런 바탕', v.theme === 'sepia' && v.background === 'rgb(244, 236, 216)', v.background)
      v = await set({ theme: 'system' })
      check('[테마] 시스템 설정 따르기: 운영체제의 밝게/어둡게와 같다', v.theme === (nativeTheme.shouldUseDarkColors ? 'dark' : 'light'), v.theme)

      v = await set({ theme: 'light', fontSize: 20 })
      check('[설정] 글자 크기를 바꾸면 본문에 반영된다', v.fontSize === '20px', v.fontSize)
      v = await set({ fontSize: 999 })
      check('[설정] 범위를 벗어난 글자 크기는 최댓값으로 맞춘다', v.fontSize === '24px' && loadSettings().fontSize === 24, v.fontSize)
      v = await set({ fontSize: 16, width: 760 })
      check('[설정] 본문 폭을 바꾸면 반영된다', v.width === '760px', v.width)
      v = await set({ width: 'auto' })
      check('[설정] 본문 폭 "창 크기에 맞춤" 은 창 크기별 폭으로 돌아간다', v.width === '860px', v.width)
      v = await set({ theme: 'nope' })
      check('[설정] 모르는 값은 받아들이지 않는다', v.theme === 'light' && loadSettings().theme === 'system', `${v.theme} / ${loadSettings().theme}`)
      await set({ theme: 'light' })

      await call(`side('files')`)
      v = await set({ language: 'en' }, 900)
      check('[언어] English: 화면 문구가 바로 바뀐다', v.lang === 'en' && v.sideTab === 'Files', `${v.lang} ${v.sideTab}`)
      check('[언어] English: 메뉴도 바로 바뀐다', menuHas('File') && menuHas('Theme') && !menuHas('파일'))
      await call(`command('settings')`)
      await wait(300)
      v = await look()
      check('[설정] 설정 화면이 열리고 문구가 언어를 따른다', v.settingsOpen && v.settingsTitle === 'Settings', `${v.settingsOpen} ${v.settingsTitle}`)
      v = await set({ language: 'ko' }, 900)
      check('[언어] 한국어로 돌아온다', v.lang === 'ko' && v.sideTab === '파일' && v.settingsTitle === '설정' && menuHas('파일'), `${v.lang} ${v.sideTab} ${v.settingsTitle}`)
      await call(`command('settings')`)
      await call(`side(null)`)
      check('[설정] 설정을 바꾸는 동안 문서가 바뀌지 않는다', !(await snap()).dirty && read(file) === original)
      updateSettings({ ...DEFAULT_SETTINGS })
    }

    // 저장 규칙 (파일 처리 단독)
    const guard = fresh('english.md', 'guard.md')
    const disk = read(guard)
    const stale = saveDoc(guard, '덮어쓰기', disk + '옛 내용')
    check('디스크가 내가 아는 내용과 다르면 저장을 거부한다', !stale.ok && stale.conflict === true && read(guard) === disk)
    const good = saveDoc(guard, disk + '추가\n', disk)
    check('디스크가 내가 아는 내용과 같으면 저장한다', good.ok && read(guard) === disk + '추가\n')
    check('저장 뒤 임시 파일이 남지 않는다', !readdirSync(dir).some((n) => n.includes('.saving-')))
  } catch (e) {
    failed++
    console.log(`시험 중 오류: ${e instanceof Error ? e.stack : String(e)}`)
  }
  console.log(failed === 0 ? '\n모두 통과' : `\n실패 ${failed}개`)
  app.exit(failed === 0 ? 0 : 1)
}

// ---- 화면 캡처 ----

export async function takeShots(root: string, win: BrowserWindow): Promise<void> {
  const out = join(root, 'reports')
  mkdirSync(out, { recursive: true })
  const js = <T>(code: string): Promise<T> => win.webContents.executeJavaScript(code, true) as Promise<T>
  const shot = async (name: string): Promise<void> => {
    await wait(700)
    writeFileSync(join(out, `stage1-${name}.png`), (await win.capturePage()).toPNG())
  }
  const scrollTo = (selector: string): Promise<unknown> =>
    js(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (el) el.scrollIntoView({ block: 'start' }); return !!el })()`)
  try {
    // 운영체제가 어둡게 설정돼 있어도 앞쪽 캡처는 라이트로 찍는다.
    updateSettings({ ...DEFAULT_SETTINGS, theme: 'light' })
    win.setSize(1100, 900)
    await wait(2500)
    {
      await js(`document.getElementById('scroll').scrollTop = 0`)
      await shot('1-top')
      await scrollTo('svg[id^=mmd-], .milkdown-code-block')
      await wait(1500)
      await scrollTo('svg[id^=mmd-], .milkdown-code-block')
      await shot('2-diagram')
      const labels = await js<number[]>(
        `[...document.querySelectorAll('svg[id^=mmd-] foreignObject')].map((f) => { const d = f.firstElementChild; return d ? d.scrollWidth - Math.ceil(f.width.baseVal.value) : 0 })`
      )
      await scrollTo('.milkdown-list-item-block .milkdown-list-item-block')
      await js(`document.getElementById('scroll').scrollTop -= 200`)
      await shot('5-list')
      await scrollTo('.milkdown-table-block')
      await shot('3-table')
      {
        win.webContents.send('menu', 'mode:source')
        await wait(800)
        await js(`document.getElementById('scroll').scrollTop = 0`)
        await shot('4-source')
        win.webContents.send('menu', 'side:outline')
        await wait(600)
        await shot('6-source-outline')
        win.webContents.send('menu', 'mode:source')
        await wait(3500)
      }
      win.webContents.send('menu', 'replace')
      await wait(400)
      await js(`(() => { const i = document.querySelector('#find input'); i.value = 'mingo'; i.dispatchEvent(new Event('input')) })()`)
      await wait(800)
      await shot('7-outline-find')
      win.webContents.send('menu', 'side:files')
      await wait(1500)
      await shot('8-files')
      win.webContents.send('menu', 'side:files')

      // 3단계: 테마
      for (const theme of ['dark', 'sepia'] as const) {
        updateSettings({ theme })
        await wait(2500)
        await js(`document.getElementById('scroll').scrollTop = 0`)
        await shot(`9-${theme}-top`)
        await scrollTo('svg[id^=mmd-], .milkdown-code-block')
        await shot(`9-${theme}-diagram`)
        await scrollTo('.milkdown-table-block')
        await shot(`9-${theme}-table`)
      }
      updateSettings({ theme: 'dark' })
      win.webContents.send('menu', 'side:outline')
      win.webContents.send('menu', 'mode:source')
      await wait(1200)
      await js(`document.getElementById('scroll').scrollTop = 0`)
      win.webContents.send('menu', 'settings')
      await wait(400)
      await shot('9-dark-source-settings')
      updateSettings({ ...DEFAULT_SETTINGS })
      console.log(`구성도 라벨 ${labels.length}개 중 잘린 것 ${labels.filter((n) => n > 2).length}개`)
    }
  } catch (e) {
    console.log(`캡처 중 오류: ${e instanceof Error ? e.message : String(e)}`)
  }
  app.exit(0)
}
