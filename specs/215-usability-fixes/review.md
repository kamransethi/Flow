# Flow review — usability-fixes (spec 215)

- **Base**: `4062a9b` (develop), worktree `usability-fixes`; reviewed working tree diff (70+ changed files including carried develop edits).
- **Reviewer**: one fresh general subagent session (`ses_d57b034daffeJzpVAFr7A8qzLC`), findings-only, bounded (~35 calls). Inspected shared payloads, host viewer panel/handler, viewer app/renderSource, apply handler, pageMargins, editorExtensions placeholder, renderer cards, harness lint/WORKFLOW changes, carried LM-tool guard/ADR 0009.
- **Evidence at review**: typecheck, eslint, lint:css, lint:arch, lint:message-contracts, lint:docs, lint:specs, lint:acceptance, full Jest, Playwright diagram-viewer/usability-fixes/cli-diagram-fence, acceptance:verify 215 (+ refreshed 181/184/201/208), docs:build.

## Findings and resolutions

- **medium** `src/editor/diagramViewerPanel.ts:221` — inline OFK fence and linked `.ofk` both keyed `ofk-1`, so the second replaced the first tab and discarded unsaved source edits. **Resolved**: viewer key now includes `filePath` when present; test `keeps inline and linked diagrams of the same kind in separate tabs`.
- **medium** `src/webview/features/diagramViewerApply.ts` + `src/editor/diagramViewerPanel.ts` — Apply to note was fire-and-forget; a changed note could overwrite the wrong block or lose the edit silently. **Resolved**: apply now carries `expectedSource` (the source the viewer opened with); the editor refuses to overwrite a block whose text no longer matches, and replies `DIAGRAM_VIEWER_APPLY_RESULT` through the host back to the viewer. The viewer keeps the source pane open with an error on failure and closes it only on success. Host relays a failure result when the owning editor webview is gone. Tests: `applyDiagramSourceToDoc` (success/mismatch/missing), host relay/result tests, Playwright apply-success and apply-failure tests.
- **medium** `diagram-viewer.spec.ts`, `embedCardRenderers.test.ts` — missing tests for `createRendererCard` viewer option, host relay and `applyDiagramSourceToDoc`. **Resolved**: added `linked diagram cards open the diagram viewer` tests (toolbar action, double-click vs synthetic open-editor event, payload), host relay/result/validation tests, and `diagramViewerApply.test.ts`.
- **low** `src/editor/diagramViewerPanel.ts:180` + `diagramViewerApply.ts` — APPLY relay accepted any `kind` (e.g. `paragraph`) and `index < 1`. **Resolved**: host validates `kind` against `mermaid|ofk|d2|dot` and `index >= 1` before relaying; test proves `paragraph` is rejected.
- **low** `diagramViewerApp.ts` — clearing the source textarea set "Nothing to preview yet" while status stayed hidden. **Resolved**: empty-source branch unhides the status.

## Tests run after fixes

- `npx jest` focused suites (viewer handler, apply, renderer cards, textDiagramCardViewer, mermaid split editor): 97 passed.
- `npx playwright test diagram-viewer.spec.ts usability-fixes.spec.ts cli-diagram-fence.spec.ts`: 14 passed.
- `npm run typecheck`, eslint: clean.

## Residual risk

- Viewer live preview for Mermaid depends on `dist/mermaid.min.js` being present in the packaged extension (already shipped for the editor).
- Linked-file editing stays in each file's own Flow editor/modeler; the viewer only opens it.
