# Review — spec 196

## Phase 1 — host panel seam

- **Base**: `43f2a1f`; **reviewed commit**: `6f292a4` (diff `43f2a1f..6f292a4`); review findings fixed in the following commit.
- **Scope**: `src/editor/flowPanel.ts`, `src/editor/utils/linkRouting.ts`, `src/editor/pdf/pdfPanels.ts`, `src/editor/webviewShell.ts`, `src/editor/panelDispatcher.ts`, `src/editor/utils/linkNavigation.ts`, `src/editor/utils/pathUtils.ts`, the 15 migrated panel/HTML builder sites, and their tests.
- **Reviewer**: one fresh general subagent (`ses_d65699794ffeWtf5BE89BroOsm`), findings only, no edits.
- **Inspected**: full diff `43f2a1f..6f292a4`, the spec/plan/tasks Phase 1 requirements, connected migrations, tests and acceptance evidence.

| #   | Severity | Finding                                                                                                                                                | Resolution                                                                                                                                                                                          |
| --- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Medium   | `localResourceRoots` widened to the whole extension root for Settings, diagram viewer, graph and skills panels, which previously trusted only `dist/`. | Added optional `localResourceRoots` to the helper; those four surfaces keep their `dist/` root. Covered by `flowPanel.test.ts`.                                                                     |
| 2   | Medium   | `SKILLS_OPEN_URL` lost its https-only gate and the shared validator was case-sensitive.                                                                | Shared `isAllowedExternalLinkUrl` now takes an optional scheme allow-list, compares case-insensitively, and skills passes `["https://"]`. Test covers http, mailto, javascript and uppercase HTTPS. |
| 3   | Low      | Init data was silently dropped without a nonce; asset cache-bust always appended `?v=`.                                                                | `webviewHtml` throws when init has no nonce; asset query uses the right separator. Covered by `webviewShell.test.ts`.                                                                               |
| 4   | Low      | Surface-chrome guardrail accepted a host that passes `chrome: false`.                                                                                  | Test now rejects `chrome: false` on covered hosts.                                                                                                                                                  |
| 5   | Low      | `registerPanelSaveCancelDispatcher` had no callers after migration.                                                                                    | Removed; `panelSaveCancelHandler` is the single implementation.                                                                                                                                     |

**Focused evidence**: `typecheck`, `eslint`, `lint:arch`, `lint:message-contracts`, `lint:cycles`, `lint:dead-code`; 24 focused Jest suites (249 tests); E2E `12-spreadsheet.spec.ts --grep "standalone CSV"` (passes with a CSV containing `</script>`); acceptance re-verified for `specs/184-graph-2d-renderer/acceptance/graph-2d-renderer.md` (24 Playwright tests) and `specs/188-bpmn-editor-features/acceptance/bpmn-editor-features.md` (11 Playwright tests).

**Residual risk**: none blocking. The shared runtime path stays pure JS; the spreadsheet `</script>` fix is proven in E2E and Jest.

## Phase 3 — feedback and state parity

- **Base**: `a9043b6`; **reviewed commit**: `7af0e4c` (diff `a9043b6..7af0e4c`); review findings fixed in `213a28f`.
- **Scope**: `src/shared/messageTypes.ts`, `src/shared/payloads/spreadsheetPayloads.ts`, `src/shared/payloads/panelPayloads.ts`, `harness/checks/lint-message-contracts.js`, `harness/checks/baselines/architecture-baseline.json`, `harness/docs/DESIGN.md`, `harness/state/HARNESS-FEEDBACK.md`, plus the Phase 3 spreadsheet, PDF, Office, HTML outline, Drawing, OFK and CLI surfaces and their tests. <!-- lint-docs-ignore -->
- **Reviewer**: one fresh general subagent (`ses_d6521d364ffeheK5ewSJLL1R5F`), findings only, no edits.
- **Inspected**: full diff `a9043b6..7af0e4c`, spec/plan/tasks T008–T010, message contract changes, `SpreadsheetDocument`, `SpreadsheetApp`, renderers and statusbar, focused test evidence. `lint:message-contracts` reported 188 messages handled by the reviewer.

| #   | Severity | Finding | Resolution |
| --- | -------- | ------- | ---------- |
| 1   | High | Linked OFK export button remained hidden after the SVG rendered because `refresh()` was never called when `svg` changed (`ofkRenderer.ts`). | Call `card.refresh()` after `showPreview` and after the error state; `ofkRenderer.test.ts` asserts the Export button is visible after rendering. |
| 2   | Medium | A backup restored while the file was unreadable stayed behind the error page, and Retry replaced recovered edits with disk content (`spreadsheetDocument.ts`). | A differing restored backup clears the load error so edits are visible/dirty; `reloadFromDisk` keeps dirty recovered content and adopts disk as the saved baseline. Covered by two Jest tests. |
| 3   | Medium | Standalone edits waited on a 120 ms debounce, so a close could lose the last edit; cleanup dropped the pending report (`SpreadsheetApp.tsx`). | Scheduling now runs on a 0 ms task, `pagehide`/`beforeunload` and cleanup flush it, and Ctrl/Cmd+S prevents default and posts Save with the current snapshot. Covered by Jest tests. |
| 4   | Medium | `saveAs` wrote source-format bytes to the target path and did not update saved state (`spreadsheetDocument.ts`). | Derives the target format, refuses conversions it cannot represent instead of corrupting the file, and updates the saved state; test asserts refusal. |
| 5   | Medium | Tests did not cover backup restore/revert errors and the OFK export test clicked a hidden button. | Added Jest tests for backup restore, retry preserving recovered edits, revert read errors, save-as refusal, and Export visibility. |
| 6   | Low | Excalidraw reload/apply-state and undo-to-saved dirty tracking remain as documented limitations. | Deferred: the error boundary runs only after a render crash and the webview has no unsaved state to preserve; Apply's host round-trip has no response message yet; VS Code owns dirty lifecycle without content comparison. |

**Focused evidence after fixes**: `typecheck`; Jest `xlsxCustomEditor`, `ofkRenderer`, `reactPanelShell` (36 tests) and the 12 Phase 3 suites (162 tests); E2E `12-spreadsheet.spec.ts` (3 tests, including dirty/save/close prompt); Playwright `office-panel`, `pdf-panel`, `cli-diagram-panel`, `excalidraw`, `html-outline-panel`, `ofk-block`, `surface-chrome`; `acceptance:verify` for `specs/001-themes/acceptance/themes.md` and `specs/181-visual-uplift/acceptance/visual-uplift.md`.

**Residual risk**: full `npm run gate` and full Playwright/E2E/visual tiers run after this artifact; cross-format spreadsheet Save As reports a clear error rather than converting workbooks.

## Phase 4 - modeler seam

- **Base**: `e8ee8c3`; **reviewed commit**: `0d9af52` (diff `e8ee8c3..0d9af52`); review findings fixed in `f04f9b3`.
- **Scope**: `MODELER_*` payload family and removal of the 10 BPMN message types, descriptor fields in `src/shared/diagramFormats.json` and generated registry, `src/editor/modelerPanel.ts` + `src/editor/handlers/modelerHandler.ts` + registration from `editorsActivator`, generic webview `modelerPanelSync.ts` / `components/ModelerPanel.tsx` / `core/modelerPanel.ts`, BPMN adapter slimming, tests, harness contract scan and historical doc pointers.
- **Reviewer**: one fresh general subagent (`ses_d64f86ad2ffe5joW6E10R5dbPp`), findings only, no edits.
- **Inspected**: full diff `e8ee8c3..0d9af52`, spec/plan/tasks T011-T013, message contract and descriptor registration, file/block sync and preview round-trip, BPMN adapter, test coverage and acceptance evidence.

| #   | Severity | Finding | Resolution |
| --- | -------- | ------- | ---------- |
| 1   | Medium | AC-012 literal check still found old `BPMN_*` names in test titles (`modelerHandler.test.ts`, `bpmnPanel.test.tsx`). | Renamed test titles/comments to `MODELER_*`; `rg "BPMN_PANEL_\|BPMN_DOCUMENT_" src` now finds nothing. |
| 2   | Low | `previewCodec` in the descriptor was validated but unread; preview loader hardcoded the global name. | Set `previewCodec` to `flowBpmnPreview` and derive the preview loader global name from `DIAGRAM_FORMATS`. |
| 3   | Low | No test drove `EVENT_WIRING` to post `MODELER_OPEN` / `MODELER_PREVIEW_REQUEST` with the `format` key. | Added `extensionEventBus.test.ts` case initializing the real `extensionBridge` and asserting both posted messages include `format: "bpmn"`. |
| 4   | Low | Host, panel and file-editor handlers accepted messages with a missing `format`. | Required exact `format` matching in `openModelerBlockPanel`, `ModelerTextEditorProvider` and `ModelerPanel`; tests cover mismatched formats. |
| 5   | Low | `MODELER_OPEN` without `xml` could omit the init field and fail to load. | Restored `message.xml ?? ""` in the block-panel init. |
| 6   | Low | Untyped-protocol regression scan did not include the new `components/ModelerPanel.tsx` sender. | Added `src/webview/components/ModelerPanel.tsx` to `PANEL_FILES`. |
| 7   | Low | Live ADR 0026 still pointed at the deleted BPMN handler test behind an ignore marker. | Updated the ADR pointer to `modelerHandler.test.ts`; historical specs keep ignore markers. |
| 8   | Low | BPMN adapter hardcoded the descriptor title label. | Read `titleLabel` from the generated `bpmn` modeler descriptor (with literal fallback). |
| 9   | Low | `modelerDisabledReason` was called with the loading reason in BPMN header controls. | Header controls now pass `MODELER_LOADING_REASON` directly; the helper remains for per-action toolbar reasons. |

**Focused evidence after fixes**: `typecheck`; `lint:all` green (including `lint:message-contracts`, `lint:arch`, `lint:diagram-registry`, `lint:docs`, `lint:acceptance`); Jest `modelerHandler`, `diagramCustomEditors`, `bpmnPanel`, `extensionEventBus` (58 tests), plus the wider Phase 4 focused suites (170 tests before the review fixes); Playwright `bpmn-panel.spec.ts` (11 passed, 2 capture skips); E2E `40-feature-tour.spec.ts --grep "opens every viewer"`; `acceptance:verify` re-ran `specs/188-bpmn-editor-features/acceptance/bpmn-editor-features.md` and `specs/191-bpmn-context-menu/acceptance/bpmn-context-menu.md`.

**Residual risk**: full `npm run gate` runs after this artifact. A second modeler format will still need format checks in `LinkedContentNode` derived-preview/saved matching; `lint:diagram-registry` validates field presence but not descriptor uniqueness across future formats.

## Phase 5 - hygiene, docs and guardrails

- **Base**: `83dccec`; **reviewed commit**: `2282867` (diff `83dccec..2282867`); review findings fixed in `b8b37a3`.
- **Scope**: typed message routing for `src/webview/editor.ts`, `src/webview/excalidraw-panel/ExcalidrawApp.tsx`, `src/webview/excalidraw-panel/index.tsx`, `src/webview/bpmn-panel/previewLoader.ts`, `src/editor/diagramCustomEditors.ts`, `src/editor/handlers/excalidrawHandler.ts`, new `src/shared/payloads/excalidrawPayloads.ts` and `src/shared/payloads/panelPayloads.ts`; `EXPORT_DOCUMENT` asset payload fix; dead zoom readout sync removal in `src/webview/core/editorViewApi.ts`; AI Explain `marked()` + `.md-prose` + shared `flashIconFeedback` in `src/webview/core/uiDomEmbedCard.ts`; new `raw-create-webview-panel` / `raw-init-injection` rules in `harness/checks/lint-architecture.js` with fixture tests; `harness/docs/DESIGN.md`, `ABSTRACTIONS.md`, `RECIPES.md`; task evidence and acceptance re-verification.
- **Reviewer**: one fresh general subagent (`ses_d64c570b0ffecm4gv4CGyfc2le`), findings only, no edits.
- **Inspected**: full diff `83dccec..2282867`, spec/plan/tasks T014-T017, changed runtime callers and bundles, guardrail implementation/tests, docs pointers and focused test evidence.

| #   | Severity | Finding | Resolution |
| --- | -------- | ------- | ---------- |
| 1   | Low | Docs cited `registerFlowPanel` as living in `src/editor/flowPanel.ts`, while it lives in `src/services/flowThemeBroadcaster.ts` and is called by `attachFlowPanel`. | Updated `DESIGN.md`, `ABSTRACTIONS.md`, `RECIPES.md` and the lint message to point at `openFlowPanel`/`attachFlowPanel` and the real `registerFlowPanel` module. |
| 2   | Low | RECIPES section index omitted the new modeler recipe. | Added the `Diagram modeler format (BPMN / DMN / Form)` anchor to the index. |
| 3   | Low | AC-014's literal `.zoom-level-display` grep still matched spec/tasks/audit prose. | Reworded historical references to the zoom-level readout sync; `rg "\.zoom-level-display"` now finds nothing in `src` or these docs. |
| 4   | Low | Guardrail regexes missed computed access/aliased init assignment and could match comments. | Strip block/line comments before scanning; accept bracket access and any `window.FLOW_*_INIT` assignment shape; added fixture tests for comments, computed access and aliased init. |
| 5   | Low | Spreadsheet panel relied on `FlowStatusbar` to set `window.vscode` before `postTypedMessage`. | `src/webview/spreadsheet-panel/index.tsx` now sets `window.vscode` from `getVscodeApi()` at startup like the other panels. |
| 6   | Low | `previewLoader.ts` casts the full render-preview message to the payload type. | Deferred: the producer is the local generic modeler helper and the focused Playwright/Jest suites cover the shape; revisit when a second modeler adds payload fields. |

**Focused evidence after fixes**: `typecheck`; `lint:all` green; Jest `aiExplainPanel.sanitize`, `aiExplainTab`, `uiEmbedCard`, `layeringGuardrails`, `extensionEventBus`, `reactPanelShell`, `excalidrawHandler`, `diagramCustomEditors`, `bpmnPanel` (145 tests before the fix, plus the guardrail/spreadsheet suites after); `acceptance:verify` green for `specs/181-visual-uplift/acceptance/visual-uplift.md` and `specs/188-bpmn-editor-features/acceptance/bpmn-editor-features.md`; temporary guardrail violation file failed both rules and was removed.

**Residual risk**: full `npm run gate` and T018 final verification on `develop` run after this artifact.
