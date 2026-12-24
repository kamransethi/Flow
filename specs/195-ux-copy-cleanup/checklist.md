# Requirements checklist: ux-copy-cleanup

## Fix checklist

- [x] OpenFlowKit canvas: no `library UI unchanged` tag, no repeated `OpenFlowKit canvas · <file>` subtitle.
- [x] Presenter notes: no `From an HTML comment` tag and no HTML-comment storage footer.
- [x] Presentation overview: no `Presenting` badge; current slide keeps highlight and `aria-current`.
- [x] Presenter view and Office presentation stage: no duplicate `Esc Exit` hint beside Exit.
- [x] Office title bar: no static `Read-only` pill, `Search notes and commands` button or dead info menu.
- [x] Office ribbon: no `Read-only document` / `Read-only deck` button or `Office viewer` group; Present remains for PPTX.
- [x] Office status bar: no `Read-only · Document unchanged`, `Continuous scroll`, `16:9 · Continuous scroll` or `Offline viewer`.
- [x] Office keyboard: Find opens on Ctrl/Cmd+F only.
- [x] PDF: title derives from document name and the static `Offline` tag is gone.
- [x] PDF: Find is a toggle plus non-modal popover; Esc closes and returns focus; `#search=` still searches.
- [x] Spreadsheet: no static `Saved` tag.
- [x] Excalidraw: no static `Local changes` tag.
- [x] Editor title bar: no notifications bell or `No new notifications` menu.
- [x] Text-diagram editor: validity pill hidden until validated, readable format tab label, `Apply to note` primary action.
- [x] Word/PPT acceptance rows, screenshots and evidence refreshed and verified.

## Process checklist

- [x] Every requirement has a numbered FR id and an AC that a check verifies.
- [x] Plan names the test layer and the files or areas touched.
- [x] Tasks cover every FR (and AC) and are checked before Status: Implemented.
- [x] Mockups, research notes and evaluation reports are tracked under this spec folder.
- [x] Linked checks/tests pass and `npm run gate` is green.
