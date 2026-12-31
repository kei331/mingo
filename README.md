# Mingo

A small Markdown editor for macOS. Open a `.md` file, read it rendered, fix a few lines in place, and close it. No preview pane, no vault, no workspace.

Mingo was built for one job: reading and lightly editing Markdown that an AI wrote. It is named after the author's cat.

![Mingo in the light theme](assets/screenshot-light.png)

![A mermaid diagram in the dark theme, with find and replace open](assets/screenshot-dark.png)

## What it does

- **Single-screen editing.** The document is shown rendered and you edit it right there. A source code mode shows the raw Markdown when you need it, and a read-only mode locks the document.
- **Leaves your file alone.** Opening a file never changes it. When you edit, only the lines you touched change on disk; the rest of the file is kept byte for byte.
- **Autosave that does not lose work.** Changes are saved one second after you stop typing, through a temporary file, with a backup of the previous content. If another program changed the file in the meantime, Mingo asks instead of overwriting.
- **Follows outside changes.** When another program (an AI agent, for example) rewrites the file, the document reloads.
- **Mermaid diagrams** rendered inline, at document width, recolored with the theme.
- **Sidebar** with the Markdown files of the current folder and an outline of the document.
- **Find and replace** in both the rendered view and source code mode.
- **Themes**: light, dark, sepia, or follow the system. Font size and text width are adjustable.
- **Korean and English** interface.

## What it does not do

Tabs, folder-wide search, creating or renaming files from the sidebar, math, footnotes, raw HTML rendering, PDF or HTML export, plugins, sync.

## Known limitations

- **Front matter is not treated specially.** A YAML block at the top of a file is shown as ordinary text. It is kept as is while you edit other parts of the document, but typing inside it can reformat it.
- **macOS only for now.** The code avoids macOS-only APIs where it can, but Windows and Linux builds have not been made or tested.
- **Not code signed.** Builds are ad-hoc signed, so an app built on one Mac shows a warning on another.
- Clicking links and relative image paths are not handled yet.

## Build and run

Requires Node.js 22.12 or later and macOS.

```bash
npm install
npm start
```

To build the app bundle (`dist/mac-arm64/Mingo.app`):

```bash
npm run dist
```

Copy `Mingo.app` to `/Applications`. To make it the default app for Markdown, select a `.md` file in Finder, choose Get Info, pick Mingo under "Open with", and click "Change All".

## Tests

The tests drive the real app window against the documents in `samples/`.

| Command | What it checks |
|---|---|
| `npm run selftest` | Opening, autosave, outside changes, conflicts, outline, find and replace, file list, themes, settings |
| `npm run roundtrip` | Every sample is opened and written back unchanged, then with one line edited; only that line may differ |
| `npm run shot` | Takes screenshots into `reports/` |
| `npm run check` | Type check |

To include your own documents in the round-trip test, copy them into `fixtures/`. That folder is ignored by git.

## How it is built

Electron, TypeScript, and plain HTML/CSS with no UI framework. The rendered view is [Milkdown](https://milkdown.dev) (Crepe), source code mode is [CodeMirror](https://codemirror.net), and diagrams are drawn by [mermaid](https://mermaid.js.org). The body font is [Open Sans](https://fonts.google.com/specimen/Open+Sans) (SIL Open Font License).

## 한국어 안내

Mingo(밍고)는 맥용 가벼운 마크다운 편집기입니다. md 파일을 열면 렌더링된 화면에서 바로 읽고 고칠 수 있습니다. 열기만 해서는 파일이 바뀌지 않고, 고친 줄만 저장됩니다. 다른 프로그램이 같은 파일을 고치면 자동으로 다시 읽습니다. 이름은 만든 사람의 고양이 이름에서 땄습니다.

실행은 `npm install` 뒤 `npm start`, 앱으로 묶으려면 `npm run dist` 입니다.

## License

[MIT](LICENSE)
