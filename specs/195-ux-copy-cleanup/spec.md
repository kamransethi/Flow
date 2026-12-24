# Feature Specification: ux-copy-cleanup

**Spec**: `195-ux-copy-cleanup`
**Mockup**: `(manual)`
**Created**: 2026-12-21
**Status**: Implemented (2026-12-21)
**Workflow**: spec-kit

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

The owner found that the phase-1 visual uplift copied mockup/spec comments into
real UI copy and added decorative or duplicate chrome: the OpenFlowKit canvas
shows `OpenFlowKit canvas · library UI unchanged`, the Office viewer shows a
`Read-only` pill, a disabled `Read-only deck` button and a `Search notes and
commands` field that actually opens document find, and the presenter notes
explain their HTML-comment storage. The owner asked for these to be specified
as a checklist and fixed across every surface found.

- **Goal**: remove leaked spec/mockup annotations, static state labels that
  claim something is saved, and dead or duplicate controls from the audited
  surfaces, with focused test coverage.
- **Scope**: OpenFlowKit canvas top bar, presentation overview/presenter and
  Office present hints, Office chrome and viewer app, PDF viewer chrome/find,
  Spreadsheet and Excalidraw panel tags, editor titlebar notifications bell,
  text-diagram split editor labels, affected tests, and the Word/PPT acceptance
  rows and evidence in `specs/181-visual-uplift/acceptance/visual-uplift.*`.
- **Assumptions / exclusions**: the full phase-2 viewer shell (unified dirty
  state model, shared Find popover component, editable speaker notes) stays in
  spec 182; this change removes the misleading or duplicated chrome now and
  keeps the existing legitimate behavior (editor command-palette search,
  Office/PDF find, Present and Exit). No new dependency or message type.
- **Confirmed paraphrase**: write spec 195 with FR/AC traceability and a task
  checklist, implement every listed copy/chrome fix, update the tests and the
  completed Word/PPT acceptance evidence, and run the normal gate before
  finishing the feature branch.

## Approaches considered

- **In-place deletions and minimal wiring (chosen)**: remove each copied label
  or dead control from the surface that renders it and reuse existing helpers
  (`PanelShell`, `createButton`/`createIconButton`, `FlowStatusbar`).
- **Full phase-2 shell rewrite**: rejected here; it is already specified in
  spec 182 and would mix a large redesign into a copy cleanup.
- **Shared Find popover component for every viewer**: rejected for this pass;
  Office already has a working popup and PDF gets the same small popover
  pattern locally until phase-2 unifies it.
- **Derive PDF title from filename**: reuse `splitPanelTitle`? No: PDF receives
  a single file name, so a small local derivation (or the existing office
  `deriveDocTitle` logic) is duplicated once; we keep it local to avoid a
  cross-panel import.

## Problem

1. `src/editor/openflowCanvasBridge.ts` injects the tag
   `OpenFlowKit canvas · library UI unchanged` and a subtitle repeating the
   brand and file name.
2. `src/webview/utils/presentationOverlay.ts` shows `From an HTML comment` and
   `Stored as an HTML comment on the slide; hidden in presentation, exports and
previews.` in presenter view, plus a redundant `Presenting` badge on the
   overview card and duplicate Exit hints.
3. `src/webview/office-panel/officeChrome.ts` renders an unconditional
   `Read-only` title-bar pill, a disabled `Read-only document` / `Read-only
deck` ribbon button in an `Office viewer` group, a `Search notes and
commands` title-bar button wired to document find, an info button whose menu
   only repeats disabled labels, and static status items (`Read-only · Document
unchanged`, `Continuous scroll`, `16:9 · Continuous scroll`, `Offline
viewer`).
4. `src/webview/pdf-panel/pdfViewerApp.ts` titles every document `PDF`, shows a
   static `Offline` tag and keeps the find field plus match controls expanded
   in the header.
5. `SpreadsheetApp.tsx` shows `Saved` whenever a model exists and
   `ExcalidrawApp.tsx` shows `Local changes` before any edit.
6. `src/webview/chrome/editorTitlebar.ts` opens a fabricated `No new
notifications` menu from the bell.
7. `src/webview/extensions/textDiagramCard.ts` shows `Valid` before validation,
   a raw `mermaid`/`ofk` format slug in the file tab, and `Done` instead of
   `Apply to note`.

## User scenarios

- As the owner opening `sample.openflow.json`, I see the canvas title and the
  Export / Apply to note actions, not a spec caption about the library UI.
- As the owner reading presenter notes, I see the notes, not how they are
  stored in Markdown.
- As the owner opening a Word or PowerPoint file, the title bar, ribbon and
  status bar show only real document identity and actions; Find is one
  clearly named control with a platform-correct shortcut.
- As the owner opening a PDF, the panel shows the document name and a Find
  control that opens a closable popover returning focus to the toggle.
- As the owner editing a spreadsheet or drawing block, no `Saved` or `Local
changes` label appears until a real save state exists.
- As the owner editing a diagram inline, validity appears only after the
  preview validates, the tab names the format, and the primary action says
  `Apply to note`.

## Requirements

- **FR-001**: The OpenFlowKit canvas top bar shows the document title, Export
  and Apply to note, with no `library UI unchanged` tag and no repeated
  `OpenFlowKit canvas · <file>` subtitle.
- **FR-002**: Presenter notes show only the `Speaker notes` heading and the
  note text (or empty message), with no `From an HTML comment` tag or storage
  footer; the overview's current slide is marked with `is-current` and
  `aria-current` but no `Presenting` badge; presenter view and the Office
  presentation top bar do not repeat an `Esc Exit` hint beside the Exit
  control.
- **FR-003**: Office viewers show a title bar with mark, derived title,
  filename and avatar only; ribbon groups are Page/Slide, Find and Zoom with
  Present on the right for PPTX; no static `Read-only` pill, `Read-only
document`/`Read-only deck` button, `Office viewer` group, `Search notes and
commands` button, info menu, or static status items; `Ctrl/Cmd+F` opens
  document find (no `K` alias).
- **FR-004**: The PDF viewer titles the panel from the document name, drops the
  `Offline` tag, shows a Find toggle in the header, and opens a non-modal Find
  popover with a labelled input, match count, previous/next and close; Escape
  closes it and returns focus to the toggle, Enter/Shift+Enter navigate
  matches, and Ctrl/Cmd+F opens it. A `#search=` open still pre-fills and runs
  the search.
- **FR-005**: The Spreadsheet panel never shows a static `Saved` tag and the
  Excalidraw panel never shows a static `Local changes` tag.
- **FR-006**: The editor title bar has no notifications bell and no
  `No new notifications` menu.
- **FR-007**: The text-diagram split editor hides the validity pill until a
  validation result exists, names the format with its display label in the
  file tab instead of the raw slug, and labels its primary action
  `Apply to note`.
- **FR-008**: Focused tests cover every changed surface; Word and PowerPoint
  acceptance rows in `specs/181-visual-uplift/acceptance/visual-uplift.md` describe the new
  chrome and pass `npm run acceptance:verify -- specs/181-visual-uplift/acceptance/visual-uplift.md`
  with refreshed screenshots and production-surface hashes.

## Clarifications

- None; the owner asked to fix every item from the audit list.

## Acceptance criteria

- **AC-001** (FR-001): Jest bridge test and HTML output contain the document
  title, Export and Apply to note and no `library UI unchanged` or
  `OpenFlowKit canvas ·` text; provider no longer passes a subtitle.
- **AC-002** (FR-002): Jest presentation tests assert no notes tag/source copy,
  no overview badge with `aria-current` still set, and no duplicate Esc hint;
  Playwright office present test still covers the stage.
- **AC-003** (FR-003): Jest `officeChrome.test.ts` and Playwright
  `office-panel.spec.ts` assert the removed Office labels/controls are absent,
  Find opens the popup, and the remaining Page/Slide, Find, Zoom and Present
  controls work.
- **AC-004** (FR-004): Jest `pdfPanelShell.test.ts` asserts derived title, no
  tag, Find toggle opens the popover and Escape closes it with focus return;
  Playwright `pdf-panel.spec.ts` find, `#search=` and narrow-header tests pass.
- **AC-005** (FR-005): No `tag` prop is passed in spreadsheet or Excalidraw
  panels; their tests/typecheck pass.
- **AC-006** (FR-006): Jest `editorChrome.test.ts` asserts there is no
  Notifications button and no `No new notifications` text.
- **AC-007** (FR-007): Jest split-editor tests assert the initial pill state,
  readable format name and `Apply to note` action.
- **AC-008** (FR-008): `npm run lint:all`, focused Jest and Playwright specs,
  `acceptance:verify`, and `npm run gate` pass.

## Out of scope

- Phase-2 unified viewer shell, real dirty/save state model, shared Find
  popover component, editable presenter notes, notification center, and
  phase-2 frames (spec 182).
- Redesigning Present mode controls beyond removing the duplicate Esc hint.
- Touching phase-1 acceptance rows that remain `todo`.

## Testing

- Layer: Jest jsdom tests for DOM chrome/copy (`officeChrome`, `editorChrome`,
  `pdfPanelShell`, `mermaid-split-editor`, `textDiagramCardViewer`,
  `presentationStage`, `openflowCanvasBridge`) and Playwright browser harness
  for Office, PDF and presentation flows; acceptance evidence for the Word and
  PPT rows.
- Proof: `npm test -- <file>` per changed Jest file; `npx playwright test
src/__tests__/playwright/office-panel.spec.ts
src/__tests__/playwright/pdf-panel.spec.ts`; `npm run acceptance:verify --
specs/181-visual-uplift/acceptance/visual-uplift.md` with `FLOW_ACCEPTANCE_CAPTURE=1` to
  refresh screenshots; `npm run gate`.

## Files

| File                                                             | Role                                                                                  |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `src/editor/openflowCanvasBridge.ts`                             | Remove copied tag and subtitle from injected top bar                                  |
| `src/editor/openflowCanvasProvider.ts`                           | Stop passing the redundant subtitle                                                   |
| `src/webview/utils/presentationOverlay.ts`                       | Remove notes implementation copy, overview badge, duplicate Exit hint                 |
| `src/webview/features/presentation.css`                          | Remove styles for removed overview badge and notes footer                             |
| `src/webview/office-panel/officeChrome.ts`                       | Remove copied Office chrome and dead controls; platform shortcut via shared formatter |
| `src/webview/office-panel/officeViewerApp.ts`                    | Remove dead info/search wiring and K alias                                            |
| `src/webview/office-panel/officePresentation.ts`                 | Remove duplicate Esc hint                                                             |
| `src/webview/office-panel/office-panel.css`                      | Remove styles for deleted Office controls                                             |
| `src/webview/pdf-panel/pdfViewerApp.ts`                          | Derive title, drop tag, wire Find popover and clear highlights                        |
| `src/webview/pdf-panel/pdfFindPopover.ts`                        | Build the PDF Find toggle/popover and keep input behavior                             | <!-- lint-docs-ignore --> |
| `src/webview/pdf-panel/pdf-panel.css`                            | Style the PDF Find popover                                                            |
| `src/webview/shared/panelTitle.ts`                               | Share `deriveDocTitle` between Office and PDF panels                                  |
| `src/webview/utils/platform.ts`                                  | Host shared `currentPlatform`/`formatShortcut` without editor bundle weight           |
| `src/webview/core/editorCommands.ts`                             | Re-export the moved shortcut helpers                                                  |
| `src/webview/spreadsheet-panel/SpreadsheetApp.tsx`               | Remove static Saved tag                                                               |
| `src/webview/excalidraw-panel/ExcalidrawApp.tsx`                 | Remove static Local changes tag                                                       |
| `src/webview/chrome/editorTitlebar.ts`                           | Remove notifications bell and empty menu                                              |
| `src/webview/extensions/textDiagramCard.ts`                      | Hide initial validity, readable tab label, Apply to note                              |
| `src/webview/shared/ui/embed-card.css`                           | Let the hidden validity pill win over its inline-flex rule                            |
| `src/webview/components/PanelShell.tsx`                          | Note the retained phase-1 tag API for spec 182                                        |
| `src/__tests__/**`                                               | Update and add focused tests                                                          |
| `specs/181-visual-uplift/acceptance/visual-uplift.md`            | Update Word/PPT required items and concrete changes                                   |
| `specs/181-visual-uplift/acceptance/visual-uplift.frames.json`   | Align Word/PPT required items with the corrected rows                                 |
| `specs/181-visual-uplift/acceptance/visual-uplift.evidence.json` | Regenerated by acceptance verify                                                      |
| `specs/181-visual-uplift/acceptance/visual-uplift/*.png`         | Refreshed Word/PPT screenshots                                                        |
| `specs/001-themes/acceptance/themes.evidence.json`               | Re-verified for changed Office/PanelShell surfaces                                    |
| `harness/checks/baselines/architecture-baseline.json`            | Shrink PDF `max-lines` baseline after `pdfFindPopover` extraction                     |
