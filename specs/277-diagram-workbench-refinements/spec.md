# Feature Specification: diagram-workbench-refinements

**Spec**: `277-diagram-workbench-refinements`
**Mockup**: `(manual)`
**Created**: 2027-01-02
**Status**: Implemented (2027-01-02)
**Workflow**: spec-kit
**Surfaces**: `src/webview/text-diagram-workbench/mountTextDiagramWorkbench.ts`, `src/webview/text-diagram-workbench/viewportController.ts`, `src/webview/text-diagram-workbench/render.ts`, `src/webview/text-diagram-workbench/workbench.css`, `src/shared/payloads/textDiagramPayloads.ts`, `src/editor/diagramFileDocumentSync.ts`, `src/editor/diagramViewerPanel.ts` <!-- lint-docs-ignore -->
**Default state**: On by default — no feature flag. Text-diagram workbench opens split with the source pane visible, folds/resizes it from the top toolbar, zooms on plain wheel, and keeps Save/Apply, Edit in IDE and Copy SVG in the top toolbar.
**Visual evidence**: `specs/277-diagram-workbench-refinements/acceptance/ac-001-workbench-toolbar.png`, `ac-003-source-folded.png`, `ac-004-edit-in-ide-guard.png`, `ac-004-linked-edit-in-ide.png` <!-- lint-docs-ignore -->
**Distinct from**: `specs/276-unified-diagram-experience` by refining the shared text-diagram workbench chrome and interactions — header-hosted save/status, plain wheel zoom, foldable source pane, explicit splitter, Edit in IDE guard/collapse, clickable diagnostics, conflict reload, Copy SVG, empty state and persisted zoom — without changing the registry, card cues, canvas editors or host save model.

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

- **Goal**: Make the shared text-diagram workbench match Flow's main editor patterns and remove friction noticed after spec 276: no bottom save bar, wheel zoom, foldable/resizable source pane, an IDE-neutral Edit in IDE action that warns before discarding unsaved inline edits and collapses the source pane, plus small quality fixes (clickable diagnostics, conflict reload, Copy SVG, empty state, zoom persistence, shortcut tooltips).
- **Scope**: Shared text-diagram workbench (`src/webview/text-diagram-workbench/`) used by inline viewer, linked CLI diagram files and `.ofk` file editor; one new webview→host message `TEXT_DIAGRAM_RELOAD` with handlers for linked files and inline notes; Playwright/E2E/Jest tests and spec acceptance evidence.
- **Assumptions / exclusions**: Source pane stays visible (split mode) by default; folding and zoom persistence use webview localStorage per panel (not synced across tabs). Edit in IDE shows Save/Revert/Cancel only for inline mode where incoming IDE edits can overwrite local workbench edits; file mode already mirrors edits into the TextDocument within 250 ms, so it opens the same buffer beside the workbench without a misleading warning. Canvas editors (Excalidraw, OFK canvas) and modelers are unchanged.
- **Confirmed paraphrase**: owner approved the five requested refinements (top-toolbar save/actions, wheel zoom, foldable source pane with toolbar icon, resizable divider, Edit in IDE with collapse and save/revert guard) and the reviewer's additional UX improvements and corrections: clickable problems, header dirty/status pill, Copy SVG, empty state, Reload from disk/note, persisted zoom, shortcut tooltips, house splitter resizer (`bindSidePanelResizer`), and inline-only dirty guard.

## Approaches considered

- **Option 1 (chosen)**: keep all workbench changes inside `src/webview/text-diagram-workbench/`, reuse existing house primitives (`PanelShell` slots/tag/overflow, `bindSidePanelResizer`, `createEmptyState`, `copyToClipboard`, `modSymbol`), and add one narrow `TEXT_DIAGRAM_RELOAD` message for conflict recovery in the two host sync paths.
- **Option 2**: keep the bottom save bar and add a second toolbar — rejected: duplicates save actions and keeps wasted vertical space the owner asked to remove.
- **Option 3**: reuse the close guard wording for Edit in IDE in both modes — rejected: file mode already mirrors edits into the buffer, so a save/revert warning is misleading; only inline mode needs the guard.

## Problem

Spec 276 shipped the shared workbench, but its chrome and interactions diverge from Flow's main editor: Save/Apply sits in a bottom bar while other actions are in the header, wheel scrolling never zooms, the source pane cannot be folded and its CSS resize grip is unlabeled and keyboard-inaccessible, “Open source in VS Code” is IDE-specific and opens without warning or collapsing the source pane, diagnostics are not clickable, save conflicts offer no reload recovery, the blank source shows an error card, preview zoom is not remembered, and toolbar actions lack shortcut tooltips.

## User scenarios

- As a note author, I see Save/Apply, Edit in IDE and Copy SVG in the workbench top toolbar with no bottom bar, and my dirty/saved/conflict state stays announced in the header.
- As a note author, I roll the mouse wheel over the preview to zoom at the pointer, and my chosen zoom is restored next time the same panel opens; Fit resets it.
- As a note author, I fold the source pane from the top toolbar to see more diagram and bring it back with the same icon, and I drag or arrow-key the divider to size the pane.
- As a note author with unsaved inline edits, I click Edit in IDE, choose Save, Revert or Cancel before the note opens beside me, and the source pane collapses after the edit opens in my IDE.
- As a note author, I click a diagnostic to jump to and select that source line; on save conflict I reload from disk/note; with empty source I see a friendly placeholder.
- As a screen-reader or keyboard user, the splitter, source toggle, status announcements and toolbar actions are labeled and operable by keyboard.

## Requirements

- **FR-001**: The workbench removes the bottom save bar. Save/Apply, Edit in IDE and Copy SVG live in the PanelShell top toolbar (Save/Apply pinned commit tier; Edit in IDE hides only into overflow when narrow), the source toggle lives in the leading slot, and the dirty/saved/conflict status is the header tag pill carrying `role="status"` and `aria-live="polite"`. Save errors render in a non-blocking banner above the body so the source stays editable and visible.
- **FR-002**: Plain mouse-wheel over the preview zooms at the pointer without requiring Ctrl/Cmd; horizontal-only wheel events keep scrolling, and keyboard/zoom menu/Fit behavior stays. Wheel delta is normalized for pixel/line/page modes with a comfortable zoom step.
- **FR-003**: A top-toolbar icon toggles the source pane (and splitter) hidden/visible for every workbench surface; the pane is visible by default (split mode), the button updates its label/`aria-pressed`/`aria-controls`, and visibility persists per webview in localStorage (`flowTextDiagramSourceVisible`).
- **FR-004**: An explicit divider between source and preview replaces CSS `resize: horizontal`, reusing `bindSidePanelResizer` for pointer drag and ArrowLeft/ArrowRight keyboard resizing (`role="separator"`, `aria-orientation="vertical"`, `aria-valuemin`, `aria-valuemax`, `aria-valuenow`), clamped to min/max widths; a 12px hit area preserves the existing 12px pane spacing.
- **FR-005**: “Open source in VS Code” is renamed **Edit in IDE** everywhere in the workbench and tests. Activating it opens the source beside in the host IDE, collapses the source pane on proceed, and for inline mode with unsaved changes shows Save / Revert / Cancel first: Save proceeds only after a successful save; Revert restores the saved source (and resyncs file mode if applicable) before opening; Cancel closes the prompt and keeps the pane. File mode opens directly and collapses the pane because edits are already mirrored into the TextDocument.
- **FR-006**: Render problems and line diagnostics are clickable: activating one with a line number expands the source pane if folded, focuses the textarea, selects that line, and scrolls it into view (problems without a line stay plain text).
- **FR-007**: Save-conflict/error cards offer Reload from disk (file mode) or Reload from note (inline mode), posting `TEXT_DIAGRAM_RELOAD`; the host reads the current disk/note source, updates its revision/state, and posts `TEXT_DIAGRAM_DOCUMENT_UPDATE` with the source and revision so the workbench clears the conflict, marks saved and re-renders. Read failures report an error without destroying local edits.
- **FR-008**: The export slot has a Copy SVG action that copies the current preview SVG markup with `copyToClipboard` when available and shows brief Copied / Copy failed feedback; disabled/no-op when there is no rendered SVG.
- **FR-009**: Empty/whitespace source renders a neutral empty state (icon, “Nothing to preview yet”, short hint) instead of an error card, and the source textarea has a placeholder.
- **FR-010**: Preview zoom level persists per webview in localStorage (`flowTextDiagramZoom`) and is restored on mount; Fit stores the fit state so the next open fits again; invalid stored values fall back to fit.
- **FR-011**: Save/Apply and Edit in IDE buttons carry tooltips; Save/Apply includes the platform shortcut (`⌘S` / `Ctrl+S`) via `modSymbol`, and Edit in IDE notes it opens beside.
- **FR-012**: Jest, Playwright harness and E2E tests cover every AC and locator/label change; spec 277 acceptance screenshots are captured and viewed; spec 276 screenshots are refreshed where the workbench chrome changed; spec 276 records the refinement pointer.

## Clarifications

- **Header status**: the PanelShell header tag element doubles as `.text-workbench-status` with `role="status"`, `aria-live="polite"`, `aria-atomic="true"` and `data-state`; no separate bottom status.
- **Source fold vs split**: the workbench still opens in split mode by default; folding is user-driven and persisted per panel webview; opening Edit in IDE deliberately collapses the pane (owner override of spec 276 FR-012 split-on-open wording for that action).
- **File-mode dirty guard**: omitted because edits reach the native TextDocument buffer after 250 ms; the native editor shows the same buffer, so Save/Revert is only meaningful inline.
- **Persistence model**: localStorage keys are per webview document (panel), matching the main editor's outline toggle pattern; cross-tab sync is out of scope.
- **Copy fallback**: uses the shared `copyToClipboard` utility (Clipboard API with execCommand fallback); no new dependency.
- **No mockup**: these are refinements to the existing workbench chrome and interactions, fully described by FR/AC; no mockup artifact is produced, and acceptance screenshots land with implementation (waives checklist item 4).

## Acceptance criteria

- **AC-001** (FR-001, FR-011): Playwright verifies the workbench has no `.text-workbench-savebar`, the header shows Save/Apply, Edit in IDE and Copy SVG, the header `.text-workbench-status` is visible with `aria-live="polite"`, Save/Apply and Edit in IDE have tooltips (Save includes the shortcut), and a save conflict banner keeps the source editable; screenshot captured.
- **AC-002** (FR-002, FR-010): Playwright verifies a plain mouse wheel over the preview changes the zoom readout at the pointer, `Fit` resets zoom, and a non-fit zoom survives a page reload via localStorage.
- **AC-003** (FR-003, FR-004): Playwright verifies the leading toolbar toggle hides and shows `.cli-diagram-source-pane` and persists across reload, and the divider `role="separator"` changes source width by keyboard arrows and pointer drag with updated `aria-valuenow`; folded state screenshot captured.
- **AC-004** (Journey, FR-005): Playwright verifies inline Edit in IDE shows the Save/Revert/Cancel guard when dirty (Cancel sends nothing; Revert restores and opens; Save opens only after success) and collapses the source pane; file mode opens directly and collapses; E2E linked-file journey still edits beside with live sync and captures updated screenshot.
- **AC-005** (FR-006): Playwright verifies activating a line problem expands a folded source pane and selects the problem line in the textarea.
- **AC-006** (FR-007): Jest verifies `TEXT_DIAGRAM_RELOAD` reads disk (file) or note fence (inline), updates revision/state and posts `TEXT_DIAGRAM_DOCUMENT_UPDATE`; Playwright verifies the conflict card action posts reload and applies the update to clear the conflict.
- **AC-007** (FR-008, FR-009): Playwright verifies Copy SVG copies the current markup and shows feedback, and blank source shows a neutral `.ui-empty-state` with an editable placeholder textarea and no error card.
- **AC-008** (FR-012): Jest, Playwright smoke, E2E smoke, `lint:all` and `npm run gate` pass; spec 277 acceptance images exist and were viewed; no remaining workbench label “Open source in VS Code” in touched code/tests; spec 276 clarification points to spec 277.

## Out of scope

- Cross-tab/webview syncing of source-fold, zoom or splitter state.
- Changing canvas editors, modelers, registry rows, card cues, export menu or LM tools.
- New dependencies or a settings entry/feature flag.
- Auto-reloading on external change (reload remains a user action on conflict).

## Testing

- Layer: Playwright harness (`src/__tests__/playwright/diagram-viewer.spec.ts`, `cli-diagram-panel.spec.ts`, `ofk-file-viewer.spec.ts`, `surface-chrome.spec.ts`, `usability-fixes.spec.ts`) for workbench DOM/interactions and geometry; Jest (`src/__tests__/editor/diagramFileDocumentSync.test.ts`, `src/__tests__/editor/handlers/diagramViewerHandler.test.ts`) for host reload/sync; E2E `src/__tests__/e2e/45-unified-diagram.spec.ts` for real IDE Edit in IDE/collapse/sync with refreshed and new acceptance screenshots.
- Proof: `npm run build:playwright-harness`, focused `npx playwright test src/__tests__/playwright/{diagram-viewer,cli-diagram-panel,ofk-file-viewer,surface-chrome,usability-fixes}.spec.ts`, focused Jest files, `FLOW_ACCEPTANCE_CAPTURE=1` E2E for `45-unified-diagram.spec.ts`, `npm run lint:all`, `npm run gate`.
- AC mapping: AC-001/002/003/004/007 Playwright diagram-viewer + cli-diagram-panel + usability-fixes; AC-004 also E2E; AC-005 ofk-file-viewer; AC-006 Jest + cli-diagram-panel; AC-008 gate and acceptance.

## Files

| File | Role |
| --- | --- |
| `src/webview/text-diagram-workbench/mountTextDiagramWorkbench.ts` | Header actions, status tag, source toggle, splitter, Edit in IDE guard/collapse, clickable problems, reload action, Copy SVG, empty state, zoom/copy wiring |
| `src/webview/text-diagram-workbench/viewportController.ts` | Plain wheel zoom and persisted zoom |
| `src/webview/text-diagram-workbench/render.ts` | Empty-source outcome marker |
| `src/webview/text-diagram-workbench/workbench.css` | Toolbar/status/error banner, splitter, problem buttons, fold layout |
| `src/shared/payloads/textDiagramPayloads.ts` | `TEXT_DIAGRAM_RELOAD` webview→host message |
| `src/editor/diagramFileDocumentSync.ts` | File reload from disk handler |
| `src/editor/diagramViewerPanel.ts` | Inline reload from note handler |
| Playwright/Jest/E2E tests and spec 277/276 artifacts | Verification and evidence |
