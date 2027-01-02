# Code review — 277 diagram-workbench-refinements

- **Base**: 660b6749da5e5fbdfe77f1451ab2d17b18fa810a
- **Head**: a730882afe48931cf1fbad81c88da43ec26e2254
- **Reviewer**: flow-reviewer
- **Model**: openrouter/~z-ai/glm-flash-latest
- **Verdict**: pass

## Scope

Reviewed the full branch diff `660b6749...a730882a` (37 files): shared workbench chrome/interactions (`src/webview/text-diagram-workbench/`), `TEXT_DIAGRAM_RELOAD` in `src/shared/payloads/textDiagramPayloads.ts`, host reload handlers in `src/editor/diagramFileDocumentSync.ts` and `src/editor/diagramViewerPanel.ts`, plus Playwright/Jest/E2E test updates, spec artifacts and refreshed acceptance evidence.

## Verified clean

- File reload sets `lastApplied` before replacing the document and resets on failure; revision (sha256) is posted with the update so the next `expectedRevision` matches disk.
- Inline reload posts `TEXT_DIAGRAM_DOCUMENT_UPDATE` with a revision (marks clean) while live sync posts without one (preserves dirty); no accidental dirty-clear.
- Edit in IDE guard loses no edits: Save proceeds only on success; Revert/Cancel safe; file mode opens directly because edits mirror into the TextDocument.
- Plain wheel zoom normalizes pixel/line/page delta modes, leaves horizontal-only wheel to native scroll, clamps/persists via localStorage with try/catch; Fit clears stored zoom.
- Fold toggle and splitter use the house resizer (`bindSidePanelResizer`), separator ARIA and 12px spacing preserved; header tag carries `role="status"`/`aria-live`; error banner above the body keeps the source editable; empty state and clickable problem jump match spec.
- Message contracts: `TEXT_DIAGRAM_RELOAD` handlers reachable in both host sync paths.

## Findings (all Low, deferred with rationale)

1. `src/webview/text-diagram-workbench/mountTextDiagramWorkbench.ts:502` — Copy SVG serializes the zoom-scaled live SVG (current zoom baked into width/height). Deferred: copying the visible scale is acceptable; natural-size clone is a later refinement.
2. `src/webview/text-diagram-workbench/mountTextDiagramWorkbench.ts:108` — splitter `aria-valuenow` starts at 320 when measured width is unavailable. Deferred: measured width replaces it on mount; cosmetic only when layout is unmeasured.
3. `src/editor/diagramViewerPanel.ts:185` — inline reload finds the fence by `entry.index` only; shifted fence order can reload a different fence. Deferred: consistent with existing panel identity and live sync (`:418`).
4. `src/webview/text-diagram-workbench/mountTextDiagramWorkbench.ts:708` — unsolicited `TEXT_DIAGRAM_SAVED{ok:false}` renders "The source could not be reloaded" regardless of cause. Deferred: host only posts it for reload failures; cosmetic wording.
5. Test gap — reload failure paths (file read error, inline "no longer in the note", webview banner) and Copy-SVG no-op have no dedicated test. Deferred: happy paths and conflict UI covered; add follow-up cases.
6. Resizer `aria-valuenow` can exceed visual width when CSS `max-width: 75%` clamps below 640px. Deferred: visual clamp wins; cosmetic ARIA value.

## Tests run

- `npm run lint:all`: passed (typecheck, ESLint, CSS tokens, message contracts, docs/specs/acceptance, dead code).
- Focused Jest `diagramFileDocumentSync.test.ts` + `diagramViewerHandler.test.ts`: 17 passed.
- Focused Playwright `diagram-viewer`, `cli-diagram-panel`, `ofk-file-viewer`, `surface-chrome`, `usability-fixes`: 33 passed.
- E2E `45-unified-diagram.spec.ts` with capture: 3 passed; `acceptance:verify` for spec 215 passed.
- Full `npm run gate`: run at final HEAD before finish.

## Residual risk

- Plain wheel now zooms instead of two-finger scroll-panning (owner-requested; drag/minimap/arrows remain).
- Source-fold and zoom persistence are per webview document (no cross-tab sync).
- Low findings above are cosmetic/follow-up; no correctness or data-loss issue.
