// 앱에 나오는 모든 문구. 코드에는 문구를 직접 쓰지 않고 여기서 꺼내 쓴다.
// ko 와 en 의 항목은 항상 같아야 한다 (en 의 타입이 ko 와 같도록 강제해서 빠지면 빌드 검사에서 잡힌다).
import type { Language, Locale } from './shared'

const ko = {
  // 메뉴
  'menu.about': '{app}에 관하여',
  'menu.hide': '{app} 가리기',
  'menu.hideOthers': '기타 가리기',
  'menu.unhide': '모두 보기',
  'menu.quit': '{app} 종료',
  'menu.file': '파일',
  'menu.new': '새 문서',
  'menu.open': '열기…',
  'menu.save': '저장',
  'menu.saveAs': '다른 이름으로 저장…',
  'menu.reload': '디스크에서 다시 불러오기',
  'menu.close': '창 닫기',
  'menu.edit': '편집',
  'menu.undo': '실행 취소',
  'menu.redo': '다시 실행',
  'menu.cut': '잘라내기',
  'menu.copy': '복사',
  'menu.paste': '붙여넣기',
  'menu.selectAll': '모두 선택',
  'menu.view': '보기',
  'menu.modeSource': '소스 코드 모드',
  'menu.modeReadonly': '읽기 전용 모드',
  'menu.zoomIn': '확대',
  'menu.zoomOut': '축소',
  'menu.zoomReset': '실제 크기',
  'menu.fullscreen': '전체 화면',
  'menu.devtools': '개발자 도구',
  'menu.window': '윈도우',
  'menu.minimize': '최소화',
  'menu.zoom': '확대/축소',
  'menu.front': '모두 앞으로 가져오기',
  'menu.openFolder': '폴더 열기…',
  'menu.find': '찾기',
  'menu.findNext': '다음 찾기',
  'menu.findPrev': '이전 찾기',
  'menu.replace': '바꾸기',
  'menu.sidebar': '사이드바',
  'menu.sideFiles': '파일 목록',
  'menu.sideOutline': '목차',

  'menu.settings': '설정…',
  'menu.theme': '테마',
  'theme.light': '라이트',
  'theme.dark': '다크',
  'theme.sepia': '세피아',
  'theme.system': '시스템 설정 따르기',

  // 설정 화면
  'settings.title': '설정',
  'settings.theme': '테마',
  'settings.fontSize': '글자 크기',
  'settings.width': '본문 폭',
  'settings.widthAuto': '창 크기에 맞춤',
  'settings.language': '언어',
  'settings.languageSystem': '시스템 설정 따르기',
  'settings.reset': '기본값으로 되돌리기',
  'settings.close': '닫기',
  'lang.ko': '한국어',
  'lang.en': 'English',

  // 화면
  'doc.untitled': '제목 없음',
  'mode.source': '소스 코드 모드',
  'mode.readonly': '읽기 전용 모드',
  'status.saved': '저장됨',
  'status.saving': '저장 중…',
  'status.edited': '수정됨',
  'status.failed': '저장 실패: {reason}',
  'status.reloaded': '바깥에서 바뀐 내용을 불러옴',

  // 사이드바
  'side.files': '파일',
  'side.outline': '목차',
  'side.openFolder': '폴더 열기…',
  'side.noFolder': '열린 폴더가 없습니다.',
  'side.noDocs': '이 폴더에는 마크다운 파일이 없습니다.',
  'side.truncated': '폴더가 커서 일부만 보여줍니다.',
  'side.noHeadings': '이 문서에는 제목이 없습니다.',

  // 찾기·바꾸기
  'find.placeholder': '찾기',
  'find.replacePlaceholder': '바꿀 말',
  'find.none': '결과 없음',
  'find.count': '{current} / {total}',
  'find.prev': '이전',
  'find.next': '다음',
  'find.matchCase': '대소문자 구분',
  'find.replace': '바꾸기',
  'find.replaceAll': '모두 바꾸기',
  'find.close': '닫기',

  // 배너
  'conflict.text': '이 파일이 바깥에서 바뀌었는데, 저장하지 않은 내 수정이 있습니다. 어느 쪽을 남길까요?',
  'conflict.mine': '내 수정 유지',
  'conflict.theirs': '디스크 내용 불러오기',
  'gone.text': '이 파일이 디스크에서 없어졌거나 옮겨졌습니다. 내용은 화면에 남아 있습니다.',
  'gone.restore': '같은 위치에 다시 저장',

  // 대화상자
  'close.unsaved': '저장하지 않은 수정이 있습니다. 닫으면 수정한 내용이 사라집니다. 닫을까요?',
  'discard.confirm': '저장하지 않은 수정이 있습니다. 버릴까요?',
  'dialog.markdown': '마크다운'
}

const en: Record<keyof typeof ko, string> = {
  'menu.about': 'About {app}',
  'menu.hide': 'Hide {app}',
  'menu.hideOthers': 'Hide Others',
  'menu.unhide': 'Show All',
  'menu.quit': 'Quit {app}',
  'menu.file': 'File',
  'menu.new': 'New',
  'menu.open': 'Open…',
  'menu.save': 'Save',
  'menu.saveAs': 'Save As…',
  'menu.reload': 'Reload from Disk',
  'menu.close': 'Close Window',
  'menu.edit': 'Edit',
  'menu.undo': 'Undo',
  'menu.redo': 'Redo',
  'menu.cut': 'Cut',
  'menu.copy': 'Copy',
  'menu.paste': 'Paste',
  'menu.selectAll': 'Select All',
  'menu.view': 'View',
  'menu.modeSource': 'Source Code Mode',
  'menu.modeReadonly': 'Read-Only Mode',
  'menu.zoomIn': 'Zoom In',
  'menu.zoomOut': 'Zoom Out',
  'menu.zoomReset': 'Actual Size',
  'menu.fullscreen': 'Toggle Full Screen',
  'menu.devtools': 'Developer Tools',
  'menu.window': 'Window',
  'menu.minimize': 'Minimize',
  'menu.zoom': 'Zoom',
  'menu.front': 'Bring All to Front',
  'menu.openFolder': 'Open Folder…',
  'menu.find': 'Find',
  'menu.findNext': 'Find Next',
  'menu.findPrev': 'Find Previous',
  'menu.replace': 'Replace',
  'menu.sidebar': 'Sidebar',
  'menu.sideFiles': 'Files',
  'menu.sideOutline': 'Outline',

  'menu.settings': 'Settings…',
  'menu.theme': 'Theme',
  'theme.light': 'Light',
  'theme.dark': 'Dark',
  'theme.sepia': 'Sepia',
  'theme.system': 'Match System',

  'settings.title': 'Settings',
  'settings.theme': 'Theme',
  'settings.fontSize': 'Font Size',
  'settings.width': 'Text Width',
  'settings.widthAuto': 'Fit to Window',
  'settings.language': 'Language',
  'settings.languageSystem': 'Match System',
  'settings.reset': 'Reset to Defaults',
  'settings.close': 'Close',
  'lang.ko': '한국어',
  'lang.en': 'English',

  'doc.untitled': 'Untitled',
  'mode.source': 'Source Code Mode',
  'mode.readonly': 'Read-Only Mode',
  'status.saved': 'Saved',
  'status.saving': 'Saving…',
  'status.edited': 'Edited',
  'status.failed': 'Save failed: {reason}',
  'status.reloaded': 'Loaded changes made outside the app',

  'side.files': 'Files',
  'side.outline': 'Outline',
  'side.openFolder': 'Open Folder…',
  'side.noFolder': 'No folder is open.',
  'side.noDocs': 'This folder has no Markdown files.',
  'side.truncated': 'This folder is large, so only part of it is shown.',
  'side.noHeadings': 'This document has no headings.',

  'find.placeholder': 'Find',
  'find.replacePlaceholder': 'Replace with',
  'find.none': 'No results',
  'find.count': '{current} / {total}',
  'find.prev': 'Previous',
  'find.next': 'Next',
  'find.matchCase': 'Match Case',
  'find.replace': 'Replace',
  'find.replaceAll': 'Replace All',
  'find.close': 'Close',

  'conflict.text': 'This file was changed outside the app, and you have unsaved edits. Which version do you want to keep?',
  'conflict.mine': 'Keep My Edits',
  'conflict.theirs': 'Load from Disk',
  'gone.text': 'This file was deleted or moved. Its content is still shown here.',
  'gone.restore': 'Save Again at the Same Location',

  'close.unsaved': 'You have unsaved edits. Closing will discard them. Close anyway?',
  'discard.confirm': 'You have unsaved edits. Discard them?',
  'dialog.markdown': 'Markdown'
}

export type TextKey = keyof typeof ko
export type Translate = (key: TextKey, vars?: Record<string, string>) => string

const TABLES: Record<Locale, Record<TextKey, string>> = { ko, en }

export function translator(locale: Locale): Translate {
  const table = TABLES[locale]
  return (key, vars = {}) => table[key].replace(/\{(\w+)\}/g, (_m, name: string) => vars[name] ?? '')
}

/** 언어 설정을 실제 언어로 푼다. "시스템 설정 따르기" 면 시스템 언어를 본다. */
export function resolveLocale(language: Language, systemLocale: string): Locale {
  return language === 'system' ? pickLocale(systemLocale) : language
}

/** 시스템 언어가 한국어면 한국어, 아니면 영어 */
export function pickLocale(systemLocale: string): Locale {
  return systemLocale.toLowerCase().startsWith('ko') ? 'ko' : 'en'
}
