# Review — spec 276 unified diagram experience

- **Base**: 7294e516b66db0c6bb24d99b6ae88d0c545a1408
- **Head**: 1587e5da4f100c22c53516854af6769f0a3701b2
- **Reviewer**: flow-reviewer
- **Model**: openrouter/~z-ai/glm-flash-latest
- **Verdict**: pass

## Scope

Full branch diff (12,619 lines, Base..Head) reviewed across two passes (prior Head 78ce184c…, re-review at 8138ad96…). Covered: `src/webview/text-diagram-workbench/*` (mount, render, viewportController, workbench.css, svgMarkup); `diagram-viewer-panel` viewer app/index/compat shims; `src/editor/diagramViewerPanel.ts`, `diagramViewerHandler.ts`, `diagramFileDocumentSync.ts`, `diagramFenceApply.ts`, `diagramFileEditorHtml.ts`, `diagramCliFileEditor.ts`, `ofkFileEditor.ts`, `openflowCanvasProvider.ts`, `openflowCanvasBridge.ts`, `openflowCanvasConstants.ts`, `diagramCustomEditors.ts`, `diagramOpenRouter.ts`; `src/editor/utils/linkNavigation.ts`; `src/shared/diagramFormats.{ts,json}`, `diagramRegistry.generated.ts`, `diagramAdapter.ts`, `diagramFences.ts`, `fenceLocate.ts`, `payloads/textDiagramPayloads.ts`, `panelPayloads.ts`, viewer/excalidraw/ofkCanvas payloads; `src/core/graph/cliDiagramChecks.ts`, `queries/diagrams.ts`; `src/features/diagramRenderer.ts`, `documentExport.ts`, `llm/languageModelTools.ts`, `activation/editors.ts`; `src/webview/extensions/LinkedContentNode.ts`, `textDiagramCard.ts`, `diagramCardHeader.ts`, `cliDiagram.ts`, `contentRenderers/rendererCard.ts`, `cliDiagramRenderer.ts`, `drawioRenderer.ts`, `diagramAdapters.ts`; `src/webview/core/fenceInsert.ts`, `builtinCommands.ts`, `uiDomEmbedCard.ts`; `cli-diagram-panel/mountDiagramFileViewer.ts` + `index.ts`; `ExcalidrawApp.tsx`; `editor.tw.css`; `package.json` (activation events, custom editors, associations); `scripts/lib/diagramRegistry.js` and generated outputs; spec/plan/tasks/checklist; acceptance evidence for specs 188/201/215/001.

## Findings

1. **Medium (resolved)** — Registry lacked the PlantUML/Vega-Lite rows the spec claimed shipped (`src/shared/diagramFormats.json` has 9 rows; plantuml/vega only as generator-test fixtures in `src/__tests__/shared/diagramRegistry.test.ts`). Resolution at Head 8138ad96: spec Clarifications (Registry scope, PlantUML/Vega-Lite entries) and AC-013 now state PlantUML CLI and Vega-Lite side-bundle rows are covered by generator tests with no per-format branches, while live rows ship with their engine work (Vega-Lite owned by spec 233). Spec and implementation now agree; no source behavior change.
2. **Medium (resolved)** — `openFileLinkTarget` routed `external` diagram plans through plain `vscode.open`, so `.drawio.svg` link clicks opened as image instead of the Draw.io Integration extension, diverging from the double-click path. Resolution at Head 8138ad96: `src/editor/utils/linkNavigation.ts` (diff 6118–6149) routes diagram plans through `openDiagramFile(fileUri, plan.formatId, { openWith, openExternal: openDrawioExternal })` — same router and `hediet.vscode-drawio` → `vscode.open` fallback as double-click. `linkNavigation.test.ts` updated.

## Dispositioned (not fixed this pass, by owner decision)

3. **Low** — Workbench file-save race: explicit Save replaces the TextDocument with webview text, so native-editor keystrokes inside the 250 ms sync debounce window (`diagramFileDocumentSync.ts`) can be overwritten. Narrow window; documented residual.
4. **Low** — `saveCustomDocument`/`save()` in `diagramCustomEditors.ts`/`openflowCanvasProvider.ts` post `*_SAVED` from `.then()` without `.catch()`; a rejected save leaves the workbench dirty with no error surfaced. Optional follow-up.
5. **Low** — Mermaid `agent.syntax: false` makes `flow_diagram_syntax kind:"mermaid"` error instead of returning help. Deliberate capability flag.

## Residual risk

- Finding 3's race window remains; save is explicit and disk-conflict-checked, so blast radius is one debounce window of native-editor typing.
- Save/conflict core, fence-body apply with alias preservation, alias-accepting fence parsing, and router table-driven coverage verified against the diff; no other unresolved findings.

## Tests evidence

- Full `npm test`: 916 suites / 10,037 tests green.
- Green: `lint:all`, `lint:arch`, `lint:css`, `lint:docs`, `lint:acceptance`, `lint:dead-code` (as run), focused Playwright workbench specs and E2E `276-unified-diagram` green.
- Base updated to current merge-base after integrating docs-only spec 280 and the fresh spec-review artifacts; reviewer covered the same production diff from b6e9382b, no production code changed.
- Head extended past 8138ad96 by a test-only commit (`src/__tests__/e2e/openflow-canvas.spec.ts` @smoke retarget to `#flow-ofk-save` for standalone canvases, per phase-2 showApply gating); no production code changed, pass stands.
- Gate and `lint:review` not yet run; re-stamp this artifact if code changes after Head 1587e5da.
