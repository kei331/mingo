// 설정 읽기와 저장. 설정은 앱 설정 폴더의 settings.json 한 파일에 둔다.
import { app } from 'electron'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DEFAULT_SETTINGS, FONT_SIZE, type Settings, THEMES, WIDTHS } from '../shared'

const file = (): string => join(app.getPath('userData'), 'settings.json')

/** 파일에서 읽었거나 화면이 보낸 값을 믿지 않고, 아는 값만 받아들인다. 모르는 값은 기본값으로 둔다. */
export function cleanSettings(raw: unknown): Settings {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const size = Number(input.fontSize)
  return {
    theme: THEMES.includes(input.theme as Settings['theme']) ? (input.theme as Settings['theme']) : DEFAULT_SETTINGS.theme,
    fontSize: Number.isFinite(size)
      ? Math.min(FONT_SIZE.max, Math.max(FONT_SIZE.min, Math.round(size)))
      : DEFAULT_SETTINGS.fontSize,
    width: WIDTHS.includes(input.width as number) ? (input.width as number) : 'auto',
    language: input.language === 'ko' || input.language === 'en' ? input.language : 'system'
  }
}

let current: Settings | null = null
const listeners: ((settings: Settings) => void)[] = []

/** 파일에서 다시 읽는다. 파일이 없거나 깨져 있으면 기본값이다. */
export function loadSettings(): Settings {
  try {
    current = cleanSettings(JSON.parse(readFileSync(file(), 'utf8')))
  } catch {
    current = { ...DEFAULT_SETTINGS }
  }
  return current
}

export const getSettings = (): Settings => current ?? loadSettings()

export function updateSettings(patch: Partial<Settings>): Settings {
  const next = cleanSettings({ ...getSettings(), ...patch })
  current = next
  try {
    // 쓰는 도중 앱이 죽어도 설정 파일이 깨지지 않게, 다 쓴 뒤 바꿔치기한다.
    const target = file()
    mkdirSync(dirname(target), { recursive: true })
    const temp = `${target}.saving`
    writeFileSync(temp, JSON.stringify(next, null, 2) + '\n', 'utf8')
    renameSync(temp, target)
  } catch {
    // 저장에 실패해도 이번 실행에서는 바뀐 설정을 쓴다.
  }
  for (const listener of listeners) listener(next)
  return next
}

export function onSettingsChanged(listener: (settings: Settings) => void): void {
  listeners.push(listener)
}
