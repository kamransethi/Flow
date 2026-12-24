# Frame acceptance — visual-uplift

Spec: specs/181-visual-uplift/spec.md
Mockup: (not retained)
Manifest: specs/181-visual-uplift/acceptance/visual-uplift.frames.json
Created: 2026-12-19

| Frame / menu                                                     | Owning production surface                                                                                                                                                                                                                                                                                         | Concrete change                                                                                                                                                                                                                     | Test / check                                                        | Fresh screenshot                                                       | Status   |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------- | -------- |
| overview — Design language overview                              |                                                                                                                                                                                                                                                                                                                   |                                                                                                                                                                                                                                     |                                                                     |                                                                        | todo     |
| markdown — Markdown editor                                       | `src/webview/editor.ts`, `src/webview/utils/editorMeta.ts`, `src/webview/editorChrome.css`, `src/webview/core/editorUtils.ts`, `src/webview/features/presentation.css`                                                                                                                                            | In-page meta row inside the paper card with category/tag chip and dot-separated date/words/read time; preserve icon/category/Properties controls                                                                                    | `npx playwright test src/__tests__/playwright/editor-meta.spec.ts`  | `specs/181-visual-uplift/acceptance/visual-uplift/markdown-editor.png` | complete |
| ofk — OpenFlowKit canvas                                         |                                                                                                                                                                                                                                                                                                                   |                                                                                                                                                                                                                                     |                                                                     |                                                                        | todo     |
| mermaid — Mermaid inline split editor                            |                                                                                                                                                                                                                                                                                                                   |                                                                                                                                                                                                                                     |                                                                     |                                                                        | todo     |
| excalidraw — Excalidraw drawing editor                           |                                                                                                                                                                                                                                                                                                                   |                                                                                                                                                                                                                                     |                                                                     |                                                                        | todo     |
| pdf — PDF viewer                                                 |                                                                                                                                                                                                                                                                                                                   |                                                                                                                                                                                                                                     |                                                                     |                                                                        | todo     |
| word — Word document viewer                                      | `src/webview/office-panel/officeViewerApp.ts`, `src/webview/office-panel/officeChrome.ts`, `src/webview/office-panel/office-panel.css`, `src/webview/core/panelFindBar.ts`, `src/webview/core/panelZoom.ts`                                                                                                       | Shared PanelShell header (doc mark, derived title + filename), Page/Find primary slot, zoom/fit slots, shared find bar and statusbar (page, zoom, find, theme) for the Word viewer; no duplicated ribbon or read-only/search chrome | `npx playwright test src/__tests__/playwright/office-panel.spec.ts` | `specs/181-visual-uplift/acceptance/visual-uplift/word-viewer.png`     | complete |
| ppt — PowerPoint deck viewer                                     | `src/webview/office-panel/officeViewerApp.ts`, `src/webview/office-panel/officeChrome.ts`, `src/webview/office-panel/officePresentation.ts`, `src/webview/office-panel/office-panel.css`, `src/webview/office-panel/office-presentation.css`, `src/webview/core/panelFindBar.ts`, `src/webview/core/panelZoom.ts` | Shared PanelShell header with Slide nav, Find, zoom/fit slots, export-slot Present button, statusbar and fullscreen presentation stage for the deck                                                                                 | `npx playwright test src/__tests__/playwright/office-panel.spec.ts` | `specs/181-visual-uplift/acceptance/visual-uplift/ppt-viewer.png`      | complete |
| sheet — Spreadsheet editor                                       |                                                                                                                                                                                                                                                                                                                   |                                                                                                                                                                                                                                     |                                                                     |                                                                        | todo     |
| menu-text — Editor text context menu                             |                                                                                                                                                                                                                                                                                                                   |                                                                                                                                                                                                                                     |                                                                     |                                                                        | todo     |
| menu-table — Table context menu                                  |                                                                                                                                                                                                                                                                                                                   |                                                                                                                                                                                                                                     |                                                                     |                                                                        | todo     |
| menu-image — Image context menu                                  |                                                                                                                                                                                                                                                                                                                   |                                                                                                                                                                                                                                     |                                                                     |                                                                        | todo     |
| presentation — Presentation mode                                 |                                                                                                                                                                                                                                                                                                                   |                                                                                                                                                                                                                                     |                                                                     |                                                                        | todo     |
| review — Review changes                                          |                                                                                                                                                                                                                                                                                                                   |                                                                                                                                                                                                                                     |                                                                     |                                                                        | todo     |
| focus — Focus mode with collapsible sections and block selection |                                                                                                                                                                                                                                                                                                                   |                                                                                                                                                                                                                                     |                                                                     |                                                                        | todo     |
| slide-overview — Slide overview                                  |                                                                                                                                                                                                                                                                                                                   |                                                                                                                                                                                                                                     |                                                                     |                                                                        | todo     |
| presenter — Presenter view                                       |                                                                                                                                                                                                                                                                                                                   |                                                                                                                                                                                                                                     |                                                                     |                                                                        | todo     |

## Required items

### overview — Design language overview

- [ ] A calmer, sharper Flow.
- [ ] Where the language drifted
- [ ] The uplift: a flat, Finnish-calm Flow
- [ ] Phosphor Duotone
- [ ] From flat strip to ribbon
- [ ] Insert
- [ ] Ask AI
- [ ] Colour, surface, shape
- [ ] Type & rhythm

### markdown — Markdown editor

- [x] Meta row sits inside the paper card (`.editor-paper`), not in a separate bar above it
- [x] Blue category chip with folder icon shows `category · first tag` (e.g. `Product · Q4 release`), falling back to whichever exists
- [x] Stats read `Updated 18 Dec 2026 · N words · N min read` as plain dot-separated text, not a pill wrapper
- [x] Frontmatter icon button and category picker remain functional inside the chip
- [x] Properties / frontmatter control stays reachable without dominating the page header

### ofk — OpenFlowKit canvas

- [ ] Platform architecture
- [ ] OpenFlowKit canvas · note-management.openflow.json
- [ ] Export
- [ ] Apply to note
- [ ] Fit the view
- [ ] Toggle grid

### mermaid — Mermaid inline split editor

- [ ] Mermaid 1
- [ ] note-management.md
- [ ] Editing inline
- [ ] Search notes and commands⌘K
- [ ] Open viewer
- [ ] 100%
- [ ] Viewer
- [ ] Copy source
- [ ] Export
- [ ] Convert to OpenFlowKit…
- [ ] Convert to drawing…
- [ ] Open in text editor
- [ ] Convert
- [ ] Cancel
- [ ] Done
- [ ] Edit inline
- [ ] Note capture flow
- [ ] Editing Mermaid 1
- [ ] Syntax valid
- [ ] Open full-size viewer
- [ ] Fit to window
- [ ] Zoom out
- [ ] Zoom presets
- [ ] Zoom in
- [ ] Copy as SVG
- [ ] Save as SVG…
- [ ] Convert diagram to OpenFlowKit
- [ ] Convert diagram to an editable drawing
- [ ] Open the note in the text editor
- [ ] Discard changes (Esc)
- [ ] Mermaid preview of the Note capture flow

### excalidraw — Excalidraw drawing editor

- [ ] Full SDD cycle
- [ ] Drawing · note-management.md
- [ ] Local changes · not yet applied
- [ ] Cancel
- [ ] Apply to note
- [ ] Menu
- [ ] Lock
- [ ] Hand
- [ ] Selection
- [ ] Rectangle
- [ ] Diamond
- [ ] Ellipse
- [ ] Arrow
- [ ] Line
- [ ] Draw
- [ ] Text
- [ ] Image
- [ ] Eraser
- [ ] More tools
- [ ] Library
- [ ] Share
- [ ] Undo
- [ ] Redo
- [ ] Zoom out
- [ ] Zoom in
- [ ] Reset zoom

### pdf — PDF viewer

- [ ] Annual Report 2026
- [ ] northwind-annual-report-2026.pdf
- [ ] PDF · 24 pages
- [ ] Search notes and commands⌘K
- [ ] Page
- [ ] Find
- [ ] Highlight
- [ ] Annotate
- [ ] 117%
- [ ] Zoom
- [ ] Export
- [ ] Document
- [ ] Financial review
- [ ] Page 3 of 24
- [ ] Offline · PDF.js
- [ ] Toggle outline
- [ ] Previous page
- [ ] Next page
- [ ] Find in document
- [ ] Previous match
- [ ] Next match
- [ ] Highlight text
- [ ] Add a text note
- [ ] Zoom out
- [ ] Zoom presets
- [ ] Zoom in
- [ ] Fit to width
- [ ] Quarterly revenue bar chart

### word — Word document viewer

- [x] Shared PanelShell header: doc mark, derived doc title and muted filename; no static read-only pill, titlebar search or info menu
- [x] Header slots: primary Page (prev, input, /count, next) and Find toggle, zoom (out, readout presets, in), fit (Fit to width); no separate ribbon
- [x] Statusbar: Page N of M, zoom %, find status and theme; no read-only, scroll or offline labels
- [x] Existing page navigation, shared find bar, zoom presets and read-only behavior continue to work

### ppt — PowerPoint deck viewer

- [x] Shared PanelShell header: PowerPoint mark, derived deck title and muted filename; no static read-only pill, titlebar search or info menu
- [x] Header slots: primary Slide nav and Find toggle, zoom (out, readout presets, in), fit (Fit slides to width), export-slot accent Present button with play icon
- [x] Statusbar: Slide N of M, zoom %, find status and theme; no read-only, scroll or offline labels
- [x] Present opens a browser-fullscreen Flow stage: dark backdrop, centered 16:9 slide, Presenting chip/progress/navigate hint, bottom dock prev/counter/next/Exit, arrow/Home/End/Esc keys, graceful fallback without fullscreen
- [x] Existing slide navigation, shared find bar, zoom presets, selectable text and read-only behavior continue to work

### sheet — Spreadsheet editor

- [ ] Budget 2027
- [ ] budget-2027.xlsx · Flow Spreadsheet Editor
- [ ] Saved
- [ ] Cancel
- [ ] Apply to note
- [ ] IronCalc toolbar
- [ ] Undo
- [ ] Redo
- [ ] Paint format
- [ ] Format as number
- [ ] Currency format
- [ ] Percent format
- [ ] Decrease decimal
- [ ] Increase decimal
- [ ] Number format
- [ ] Decrease font size
- [ ] Font size
- [ ] Increase font size
- [ ] Bold
- [ ] Italic
- [ ] Underline
- [ ] Strikethrough
- [ ] Text colour
- [ ] Fill colour
- [ ] Borders
- [ ] Layers
- [ ] Align left
- [ ] Align centre
- [ ] Align right
- [ ] Wrap text
- [ ] Vertical align top
- [ ] Vertical align bottom
- [ ] Merge cells
- [ ] Conditional formatting
- [ ] More
- [ ] Add sheet
- [ ] All sheets

### menu-text — Editor text context menu

- [ ] note-management.md
- [ ] Context menu · editor text
- [ ] Menu specimen
- [ ] Phosphor Duotone · 18px
- [ ] Product · Q4 releaseUpdated 18 Dec 2026279 words
- [ ] Product · Q4 release
- [ ] Note management: requirements
- [ ] Acceptance criteria
- [ ] organization
- [ ] on-boarding
- [ ] on boarding
- [ ] Cut
- [ ] Copy
- [ ] Paste
- [ ] Paste without formatting
- [ ] Copy as Markdown
- [ ] Paste as Markdown
- [ ] Format
- [ ] Bold
- [ ] Italic
- [ ] Underline
- [ ] Strikethrough
- [ ] Inline code
- [ ] Highlight
- [ ] Clear formatting
- [ ] Turn into
- [ ] Insert link…
- [ ] Insert emoji
- [ ] Ask AI
- [ ] Delete selection
- [ ] Edit link / Remove link appear only when the caret is inside a link

### menu-table — Table context menu

- [ ] note-management.md
- [ ] Context menu · table cell
- [ ] Menu specimen
- [ ] Phosphor Duotone · 18px
- [ ] Product · Q4 releaseUpdated 18 Dec 2026279 words
- [ ] Product · Q4 release
- [ ] Requirements
- [ ] Notes
- [ ] Cut
- [ ] Copy
- [ ] Paste
- [ ] Row
- [ ] Column
- [ ] Move column left
- [ ] Move column right
- [ ] Align left
- [ ] Align centre
- [ ] Align right
- [ ] Table
- [ ] Insert link…
- [ ] Clear cells
- [ ] Cut / Copy / Paste · structure strip · Row / Column / Table · link · Clear cells
- [ ] Table structure
- [ ] Insert row above
- [ ] Insert row below
- [ ] Insert column left
- [ ] Insert column right
- [ ] Delete row
- [ ] Delete column
- [ ] Delete table

### menu-image — Image context menu

- [ ] note-management.md
- [ ] Context menu · local image
- [ ] Menu specimen
- [ ] Phosphor Duotone · 18px
- [ ] Product · Q4 releaseUpdated 18 Dec 2026279 words
- [ ] Product · Q4 release
- [ ] Notes at a glance
- [ ] Cut
- [ ] Copy
- [ ] Paste
- [ ] Rename
- [ ] Replace…
- [ ] Revert to original size
- [ ] Refresh
- [ ] Reveal in Finder
- [ ] Show in workspace
- [ ] Ask AI
- [ ] Ask a question…
- [ ] Explain
- [ ] Extract text
- [ ] Delete
- [ ] Local image: clipboard · Edit · Reveal · Ask AI (vision on) · Delete
- [ ] Illustration of the capture dashboard

### presentation — Presentation mode

- [ ] Presenting note-management.md
- [ ] Note management · Q4 release
- [ ] Open a business account in three days.
- [ ] Requirements
- [ ] Process
- [ ] 2 / 6
- [ ] Horizontal rule (---)
- [ ] ExitEsc
- [ ] Slide 2 of 6
- [ ] Note capture flow: capture form, tag check, note filed, editor review, request a title, keep as draft
- [ ] Previous slide (←)
- [ ] Next slide (→)
- [ ] Text size
- [ ] Slide width
- [ ] Split slides
- [ ] Exit presentation (Esc)

### review — Review changes

- [ ] note-management.md
- [ ] notes-project / docs
- [ ] 3 pending changes
- [ ] Search notes and commands⌘K
- [ ] Product · Q4 releaseUpdated 18 Dec 2026279 words
- [ ] Product · Q4 release
- [ ] Note management: requirements
- [ ] Requirements· 1 more changed block
- [ ] Process· 1 more changed block
- [ ] Reviewing change 1 of 3
- [ ] Edits from outside Flow
- [ ] Previous change
- [ ] Next change

### focus — Focus mode with collapsible sections and block selection

- [ ] note-management.md
- [ ] notes-project / docs
- [ ] Product · Q4 releaseUpdated 18 Dec 2026279 words
- [ ] Product · Q4 release
- [ ] Note management: requirements
- [ ] Requirements
- [ ] Process
- [ ] Acceptance criteria
- [ ] Collapse section (⌘↩)
- [ ] Duplicate (⌘D)
- [ ] Copy
- [ ] Move up (⌥⇧↑)
- [ ] Move down (⌥⇧↓)
- [ ] Expand section (⌘↩)

### slide-overview — Slide overview

- [ ] Slide overview note-management.md

### presenter — Presenter view

- [ ] Presenter view note-management.md
- [ ] Slide 2 of 6
- [ ] Pause timer
- [ ] Reset timer
