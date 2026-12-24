# Feature Specification: visual uplift — design consistency and acceptance

**Mockup**: `(not retained)`
**Spec**: `181-visual-uplift`
**Created**: 2026-12-19
**Status**: Implemented (2026-12-19)
**Workflow**: mockup-frames

## Sections

- Problem
- Frame requirements
- Decisions
- Behaviour
- Design
- Out of scope
- Testing
- Files

## Problem

The first visual-uplift pass left visible drift from the promised mockup: the Markdown editor kept its document meta in a bar above the page instead of the in-page pill row; the PowerPoint viewer did not match the promised titlebar/ribbon/statusbar rhythm and had no presentation stage; and the shared Word/Office chrome was not consistent with the Flow design language. The harness also lacked a hard requirement to create a spec and itemised frame checklist before promising a mockup HTML.

This spec backfills the 17 mockup frames, fixes the reported inconsistencies (in-page meta row, shared Office chrome for Word and PowerPoint, and a flow-consistent PPTX Present mode), and records the stricter mockup-first acceptance harness. Other frames remain honestly tracked in the checklist until their own verification pass.

## Frame requirements

### overview — Design language overview

Mockup frame: `overview`

Required elements from the mockup:

- A calmer, sharper Flow.
- Where the language drifted
- The uplift: a flat, Finnish-calm Flow
- Phosphor Duotone
- From flat strip to ribbon
- Insert
- Ask AI
- Colour, surface, shape
- Type & rhythm

Production mapping and design decisions: (fill in before implementation).

### markdown — Markdown editor

Mockup frame: `markdown`

Required elements from the mockup:

- note-management.md
- notes-project / docs
- In review
- Search notes and commands⌘K
- Export
- File
- History
- Paragraph
- Style
- Colour
- Blocks
- Insert
- Ask AI
- Assist
- View
- Product · Q4 release Updated 18 Dec 2026279 words2 min read
- Product · Q4 release
- Note management: requirements
- Requirements
- Process
- On this page
- Requirements4
- Process1
- Acceptance criteria3
- Notes2
- Document checks
- 1 broken link
- 279 words
- Spelling on
- 1 diagram
- Save
- Save to Git
- Undo (⌘Z)
- Redo (⇧⌘Z)
- Bold (⌘B)
- Italic (⌘I)
- Underline (⌘U)
- Strikethrough (⇧⌘S)
- Inline code (⌘E)
- Highlight (⇧⌘H)
- Text colour
- Bullet list
- Numbered list
- Task list
- Quote
- Code block
- Insert link (⌘K)
- Insert image
- Table
- Insert block
- Ask AI about this page
- Open as text
- Copy link to this file
- Start presentation
- Properties
- More
- Copy as Markdown
- Copy source
- Note capture flow preview
- Outline

Production mapping and design decisions: (fill in before implementation).

### ofk — OpenFlowKit canvas

Mockup frame: `ofk`

Required elements from the mockup:

- Platform architecture
- OpenFlowKit canvas · note-management.openflow.json
- Export
- Apply to note
- Fit the view
- Toggle grid

Production mapping and design decisions: (fill in before implementation).

### mermaid — Mermaid inline split editor

Mockup frame: `mermaid`

Required elements from the mockup:

- Mermaid 1
- note-management.md
- Editing inline
- Search notes and commands⌘K
- Open viewer
- 100%
- Viewer
- Copy source
- Export
- Convert to OpenFlowKit…
- Convert to drawing…
- Open in text editor
- Convert
- Cancel
- Done
- Edit inline
- Note capture flow
- Editing Mermaid 1
- Syntax valid
- Open full-size viewer
- Fit to window
- Zoom out
- Zoom presets
- Zoom in
- Copy as SVG
- Save as SVG…
- Convert diagram to OpenFlowKit
- Convert diagram to an editable drawing
- Open the note in the text editor
- Discard changes (Esc)
- Mermaid preview of the Note capture flow

Production mapping and design decisions: (fill in before implementation).

### excalidraw — Excalidraw drawing editor

Mockup frame: `excalidraw`

Required elements from the mockup:

- Full SDD cycle
- Drawing · note-management.md
- Local changes · not yet applied
- Cancel
- Apply to note
- Menu
- Lock
- Hand
- Selection
- Rectangle
- Diamond
- Ellipse
- Arrow
- Line
- Draw
- Text
- Image
- Eraser
- More tools
- Library
- Share
- Undo
- Redo
- Zoom out
- Zoom in
- Reset zoom

Production mapping and design decisions: (fill in before implementation).

### pdf — PDF viewer

Mockup frame: `pdf`

Required elements from the mockup:

- Annual Report 2026
- northwind-annual-report-2026.pdf
- PDF · 24 pages
- Search notes and commands⌘K
- Page
- Find
- Highlight
- Annotate
- 117%
- Zoom
- Export
- Document
- Financial review
- Page 3 of 24
- Offline · PDF.js
- Toggle outline
- Previous page
- Next page
- Find in document
- Previous match
- Next match
- Highlight text
- Add a text note
- Zoom out
- Zoom presets
- Zoom in
- Fit to width
- Quarterly revenue bar chart

Production mapping and design decisions: (fill in before implementation).

### word — Word document viewer

Mockup frame: `word`

Required elements from the mockup:

- Q4 Board Report
- q4-board-report.docx
- Read-only
- Search notes and commands⌘K
- Page
- Find
- 112%
- Zoom
- Read-only document
- Office viewer
- Q4 performance review
- Operating highlights
- Regional mix
- Page 2 of 8
- Read-only · Document unchanged
- Previous page
- Next page
- Find in document (⌘F)
- Previous match
- Next match
- Zoom out
- Zoom presets: Fit width, Fit page, 100%, 200%
- Zoom in
- Fit to width
- Document information
- Find in document
- Close find (Esc)

Production mapping and design decisions: (fill in before implementation).

### ppt — PowerPoint deck viewer

Mockup frame: `ppt`

Required elements from the mockup:

- Platform Strategy Review
- platform-strategy-review.pptx
- Read-only
- Search notes and commands⌘K
- Slide
- Find
- 92%
- Zoom
- Read-only deck
- Office viewer
- Where we win
- Three durable moats
- Distribution
- Proprietary data
- Embedded notes
- From three days to same-day
- Same-day capture by Q4
- Slide 3 of 12
- Read-only · Document unchanged
- Previous slide
- Next slide
- Find in slides (⌘F)
- Zoom out
- Zoom presets: Fit width, Fit slide, 100%, 200%
- Zoom in
- Fit slides to width
- Slides are read-only

Production mapping and design decisions: (fill in before implementation).

### sheet — Spreadsheet editor

Mockup frame: `sheet`

Required elements from the mockup:

- Budget 2027
- budget-2027.xlsx · Flow Spreadsheet Editor
- Saved
- Cancel
- Apply to note
- IronCalc toolbar
- Undo
- Redo
- Paint format
- Format as number
- Currency format
- Percent format
- Decrease decimal
- Increase decimal
- Number format
- Decrease font size
- Font size
- Increase font size
- Bold
- Italic
- Underline
- Strikethrough
- Text colour
- Fill colour
- Borders
- Layers
- Align left
- Align centre
- Align right
- Wrap text
- Vertical align top
- Vertical align bottom
- Merge cells
- Conditional formatting
- More
- Add sheet
- All sheets

Production mapping and design decisions: (fill in before implementation).

### menu-text — Editor text context menu

Mockup frame: `menu-text`

Required elements from the mockup:

- note-management.md
- Context menu · editor text
- Menu specimen
- Phosphor Duotone · 18px
- Product · Q4 releaseUpdated 18 Dec 2026279 words
- Product · Q4 release
- Note management: requirements
- Acceptance criteria
- organization
- on-boarding
- on boarding
- Cut
- Copy
- Paste
- Paste without formatting
- Copy as Markdown
- Paste as Markdown
- Format
- Bold
- Italic
- Underline
- Strikethrough
- Inline code
- Highlight
- Clear formatting
- Turn into
- Insert link…
- Insert emoji
- Ask AI
- Delete selection
- Edit link / Remove link appear only when the caret is inside a link

Production mapping and design decisions: (fill in before implementation).

### menu-table — Table context menu

Mockup frame: `menu-table`

Required elements from the mockup:

- note-management.md
- Context menu · table cell
- Menu specimen
- Phosphor Duotone · 18px
- Product · Q4 releaseUpdated 18 Dec 2026279 words
- Product · Q4 release
- Requirements
- Notes
- Cut
- Copy
- Paste
- Row
- Column
- Move column left
- Move column right
- Align left
- Align centre
- Align right
- Table
- Insert link…
- Clear cells
- Cut / Copy / Paste · structure strip · Row / Column / Table · link · Clear cells
- Table structure
- Insert row above
- Insert row below
- Insert column left
- Insert column right
- Delete row
- Delete column
- Delete table

Production mapping and design decisions: (fill in before implementation).

### menu-image — Image context menu

Mockup frame: `menu-image`

Required elements from the mockup:

- note-management.md
- Context menu · local image
- Menu specimen
- Phosphor Duotone · 18px
- Product · Q4 releaseUpdated 18 Dec 2026279 words
- Product · Q4 release
- Notes at a glance
- Cut
- Copy
- Paste
- Rename
- Replace…
- Revert to original size
- Refresh
- Reveal in Finder
- Show in workspace
- Ask AI
- Ask a question…
- Explain
- Extract text
- Delete
- Local image: clipboard · Edit · Reveal · Ask AI (vision on) · Delete
- Illustration of the capture dashboard

Production mapping and design decisions: (fill in before implementation).

### presentation — Presentation mode

Mockup frame: `presentation`

Required elements from the mockup:

- Presenting note-management.md
- Note management · Q4 release
- Open a business account in three days.
- Requirements
- Process
- 2 / 6
- Horizontal rule (---)
- ExitEsc
- Slide 2 of 6
- Note capture flow: capture form, tag check, note filed, editor review, request a title, keep as draft
- Previous slide (←)
- Next slide (→)
- Text size
- Slide width
- Split slides
- Exit presentation (Esc)

Production mapping and design decisions: (fill in before implementation).

### review — Review changes

Mockup frame: `review`

Required elements from the mockup:

- note-management.md
- notes-project / docs
- 3 pending changes
- Search notes and commands⌘K
- Product · Q4 releaseUpdated 18 Dec 2026279 words
- Product · Q4 release
- Note management: requirements
- Requirements· 1 more changed block
- Process· 1 more changed block
- Reviewing change 1 of 3
- Edits from outside Flow
- Previous change
- Next change

Production mapping and design decisions: (fill in before implementation).

### focus — Focus mode with collapsible sections and block selection

Mockup frame: `focus`

Required elements from the mockup:

- note-management.md
- notes-project / docs
- Product · Q4 releaseUpdated 18 Dec 2026279 words
- Product · Q4 release
- Note management: requirements
- Requirements
- Process
- Acceptance criteria
- Collapse section (⌘↩)
- Duplicate (⌘D)
- Copy
- Move up (⌥⇧↑)
- Move down (⌥⇧↓)
- Expand section (⌘↩)

Production mapping and design decisions: (fill in before implementation).

### slide-overview — Slide overview

Mockup frame: `slide-overview`

Required elements from the mockup:

- Slide overview note-management.md

Production mapping and design decisions: (fill in before implementation).

### presenter — Presenter view

Mockup frame: `presenter`

Required elements from the mockup:

- Presenter view note-management.md
- Slide 2 of 6
- Pause timer
- Reset timer

Production mapping and design decisions: (fill in before implementation).

## Decisions

- Mockup-first harness: `npm run mockup:new -- <name> --html <path>` creates the spec, frame manifest and itemised checklist before UI work; complete rows require a non-Draft linked spec, checked required items, passing checks, screenshot hashes and current production-surface hashes.
- Keep the repo harness self-contained; no Superpowers plugin install.
- Markdown meta: wrap the paper and meta bar in `.editor-paper`; the chip shows `category · first tag` with a folder-simple leading icon, falling back to whichever exists; stats use short date (`18 Dec 2026`) plus word count and read time, dot-separated. Preserve the frontmatter icon button, category picker and Properties control.
- Office chrome: apply the promised shared titlebar, ribbon and statusbar to DOCX and PPTX; derive the document title from the filename stem, show the filename muted, and reuse shared Flow tokens/primitives and Phosphor icons.
- PPTX Present: add an accented Present button with play icon; it opens an in-webview Flow stage and requests browser fullscreen with graceful fallback, mirroring the Markdown presentation visual language.

## Behaviour

| Trigger | Result |
| --- | --- |
| Open a Markdown note with frontmatter | Meta row renders inside the paper card: category/tag chip, updated date, word count and read time; icon/category/Properties controls remain interactive. |
| Open a `.docx` or `.pptx` | Titlebar shows doc mark, derived title, filename and Read-only pill; ribbon shows Page/Slide, Find, Zoom and Office viewer groups; statusbar reflects page/slide count, zoom and read-only state. |
| Click Find or press Cmd/Ctrl+F in an Office viewer | Find popup opens and searches, steps and closes as before; search field in the titlebar also opens it. |
| Click Present in the PPTX viewer | Requests fullscreen (if available), shows the dark Flow presentation stage with centered slide, top chip/progress/hints and bottom dock; arrows/Home/End move, Esc/Exit closes and restores the viewer. |
| Screen narrow or fullscreen denied | Ribbon/statusbar reflow or hide secondary labels cleanly; Present stage still works in-window. |

## Design

- Editor: `.editor-paper` owns the paper card; `.markdown-editor` remains the content root for harness compatibility. `editorMetaModel`/builder in `src/webview/utils/editorMeta.ts` powers the DOM and tests.
- Office: `officeViewerApp.ts` composes titlebar, ribbon, workspace, statusbar and Present overlay from shared `uiDom*` primitives; `office-panel.css` uses only Flow tokens and cascade layers. Existing `PanelShell` stays for other panels.
- Presentation: stage reuses the Flow dark tokens/classes and Phosphor icons; PptxViewer renders the deck slide from the loaded bytes in a fullscreen modal overlay.
- Refresh screenshots for the changed frames under `specs/181-visual-uplift/acceptance/visual-uplift/`.

## Out of scope

- Rebuilding unrelated mockup frames (OpenFlowKit, Mermaid, Excalidraw, PDF, Spreadsheet, menus, focus mode, review, slide overview, presenter) in this pass; their checklist rows stay todo/in-progress.
- Second-window presenter display or PPTX editing.
- Installing the Superpowers OpenCode plugin.

## Testing

- Jest: `harness/tests/acceptance.test.ts` for mockup scaffolding, required items, spec/manifest coverage, evidence and surface-hash staleness; `src/__tests__/webview/utils/editorMeta.test.ts` for meta label/date helpers.
- Playwright: `src/__tests__/playwright/editor-meta.spec.ts` for in-page meta pill placement and controls; `src/__tests__/playwright/office-panel.spec.ts` for titlebar/ribbon/statusbar, DOCX/PPTX behavior and PPTX Present fullscreen stage.
- Acceptance screenshots: `specs/181-visual-uplift/acceptance/visual-uplift/markdown-editor.png`, `word-viewer.png`, `ppt-viewer.png`, `ppt-present.png`; verified with `npm run acceptance:verify -- specs/181-visual-uplift/acceptance/visual-uplift.md`.
- `npm run gate`, `npm run test:playwright:smoke`, targeted Playwright/e2e specs.

## Files

| File | Role |
| --- | --- |
| `harness/lib/acceptance.js`, `harness/bin/acceptance.js`, `harness/checks/lint-acceptance.js`, `harness/tests/acceptance.test.ts` | Stricter mockup-first spec/checklist/manifest/evidence harness |
| `harness/docs/ACCEPTANCE.md`, `AGENTS.md`, `harness/docs/WORKFLOW.md`, `harness/docs/TESTING.md`, `harness/README.md`, `.agents/skills/flow-build/SKILL.md`, `.agents/skills/flow-ui/SKILL.md`, `docs/adr/0019-harness-lifecycle-and-acceptance.md`, `docs/adr/README.md` | Agent workflow, docs and ADR |
| `src/webview/editor.ts`, `src/webview/editorChrome.css`, `src/webview/editor.prose.css`, `src/webview/utils/editorMeta.ts`, `src/webview/features/presentation.css`, `src/webview/features/focusMode.css` | In-page meta row and paper layout |
| `src/webview/office-panel/officeViewerApp.ts`, `src/webview/office-panel/officeChrome.ts`, `src/webview/office-panel/officePresentation.ts`, `src/webview/office-panel/office-panel.css`, `src/webview/office-panel/office-presentation.css` | Shared Office titlebar/ribbon/statusbar and PPTX Present stage |
| `specs/181-visual-uplift/acceptance/visual-uplift.md`, `specs/181-visual-uplift/acceptance/visual-uplift.frames.json`, `specs/181-visual-uplift/acceptance/visual-uplift/` | Backfilled checklist, manifest, screenshots and evidence |
| `specs/181-visual-uplift/spec.md` | This spec |
