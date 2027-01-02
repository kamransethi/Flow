# 2027-01-02 - diagram workbench refinements (spec 277)

Refined the shared text-diagram workbench (spec 277) on branch `diagram-workbench-refinements`: header toolbar/status, plain wheel zoom, foldable/resizable source pane, Edit in IDE guard/collapse, clickable problems, conflict reload, Copy SVG, empty state and persisted zoom.

## Done

- Toolbar/status: removed the bottom save bar; Save/Apply (commit tier), Copy SVG (export), Edit in IDE and the source-fold toggle live in the PanelShell header; the header tag is `.text-workbench-status` with `role=status`/`aria-live`; save errors show in a banner above the body so the source stays editable; Save/Edit tooltips include the platform shortcut.
- Preview: plain wheel zooms at the pointer with normalized pixel/line/page deltas (horizontal-only wheel still scrolls); zoom persists per webview in `flowTextDiagramZoom` and Fit resets it; Copy SVG uses the shared clipboard util with brief Copied/Copy failed feedback; blank source shows a neutral empty state plus textarea placeholder.
- Source pane: leading toggle folds/unfolds the pane and splitter, persisted in `flowTextDiagramSourceVisible`; the CSS resize grip is replaced by a 12px divider using `bindSidePanelResizer` (drag + ArrowLeft/Right, separator ARIA, min 192/max 640, 12px spacing preserved).
- Edit in IDE: renamed from Open source in VS Code; inline mode with unsaved changes shows Save/Revert/Cancel (Save proceeds only after success, Revert restores and resyncs); opening collapses the source pane; file mode opens directly because 250 ms live sync already mirrors edits into the TextDocument.
- Diagnostics/recovery: line problems are buttons that expand the pane, focus the textarea and select the line; conflict cards offer Reload from disk (file) or Reload from note (inline) via new `TEXT_DIAGRAM_RELOAD`; `diagramFileDocumentSync.ts` reads disk and updates revision/document, `diagramViewerPanel.ts` reloads the fence body and posts a document update with revision.
- Tests/evidence: updated Playwright specs (`diagram-viewer`, `cli-diagram-panel`, `ofk-file-viewer`, `usability-fixes`), Jest (`diagramFileDocumentSync`, `diagramViewerHandler`), E2E `45-unified-diagram.spec.ts`; refreshed 276 acceptance screenshots, added 277 screenshots (`ac-001-workbench-toolbar`, `ac-003-source-folded`, `ac-004-edit-in-ide-guard`, `ac-004-linked-edit-in-ide`), re-verified spec 215 acceptance evidence; spec 276 clarification/checklist point to spec 277.

## Decisions

- Spec 277 owns the refinement; 276 stays implemented with a clarification pointer.
- Header status reuses the PanelShell tag element (`shell.setTag`) so the live status pill sits next to the title; error banner stays in the body to avoid covering the source pane.
- Plain wheel zoom replaces trackpad scroll-pan; drag-pan, minimap click, arrow keys and zoom presets remain.
- File mode skips the Edit in IDE dirty guard (buffer is already synced); persistence keys are per webview document (no cross-tab sync).
- `TEXT_DIAGRAM_RELOAD` is the only new shared contract; both host sync paths handle it and `lint:message-contracts` sees reachable handlers.

## Checks run

- `npm run lint:all` (typecheck, ESLint, CSS tokens, message contracts, docs/specs/acceptance, dead code) passed.
- Focused Jest (`diagramFileDocumentSync`, `diagramViewerHandler`): 17 tests passed.
- Focused Playwright (`diagram-viewer`, `cli-diagram-panel`, `ofk-file-viewer`, `surface-chrome`, `usability-fixes`): 33 tests passed.
- E2E `45-unified-diagram.spec.ts` with `FLOW_ACCEPTANCE_CAPTURE=1`: 3 tests passed; screenshots viewed.
- `acceptance:verify` for spec 215 passed; `npm run gate` and finish happen at final HEAD.

## Notes

- Main checkout has unrelated untracked `.specify/assessments/intel-ctrl-harness/`; left untouched.
- Review artifact: `specs/277-diagram-workbench-refinements/review.md`.
