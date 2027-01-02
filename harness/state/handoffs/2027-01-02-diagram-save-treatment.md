# 2027-01-02 - unified diagram save treatment (spec 281)

Unified the save treatment across every Flow-owned diagram/drawing surface on branch `diagram-save-treatment`: BPMN/DMN/Form file editors now have Save + Saved/Unsaved + explicit host save, Excalidraw/OFK/text workbench share shortcut/status vocabulary, and OFK canvas reports save failure.

## Done

- Shared: `src/webview/core/panelSave.ts` status labels, `isSaveShortcut` ignores Alt, `src/editor/textDocumentSave.ts` shared TextDocument replace/save helper, `src/editor/htmlEscape.ts`, and pure `openflowCanvasChrome.ts` extracted from the OFK canvas bridge (CSP stays in `webviewShell.ts`).
- Modelers: shared `ModelerPanel.tsx` tracks dirty state, adds file-mode `Save` commit item and `Saved`/`Unsaved` tag (block mode shows `Unsaved` only when dirty), Cmd/Ctrl+S saves file or applies block, new typed `MODELER_DOCUMENT_SAVE` / `_RESULT`; host `modelerPanel.ts` applies latest XML then calls `document.save()`, failure keeps dirty with Retry; block Cancel/Apply unchanged.
- Excalidraw: shared shortcut/status helpers, file save failure keeps dirty and shows error, block Cmd/Ctrl+S applies to note; `DRAWING_DOCUMENT_SAVED` carries optional ok/error.
- OpenFlowKit canvas: `OFK_CANVAS_SAVED` carries optional ok/error; topbar status pill shows Saved/Unsaved/Saving…/Save failed, Save disabled while saving, failure title holds reason; provider reports ok/error.
- Text workbench: shared shortcut/status vocabulary (`Unsaved` now, was `Unsaved changes`); save/conflict/reload/close guard unchanged.
- Tests/evidence: Playwright file-mode save/status/keyboard/failure tests for BPMN/DMN/Form, new `ofk-canvas-chrome.spec.ts`, Excalidraw/OFK/panel/jsdom Jest tests, E2E `.form` save writes disk; spec 281 four acceptance rows captured/viewed/verified; existing 188/191/201 checklists re-verified; screenshots refreshed where UI changed.

## Decisions

- Modeler file mode remains `CustomTextEditorProvider` on a `TextDocument`; explicit Save applies latest XML then calls `document.save()` so VS Code dirty dot/Save As/Revert/hot exit still work.
- Block-mode modelers show the dirty tag only when dirty to avoid clean screenshot churn.
- OpenFlowKit keeps its injected HTML topbar instead of React `PanelShell` because it wraps the bundled third-party canvas HTML; save semantics/status are aligned.
- `draw.io` remains external via `hediet.vscode-drawio`; spreadsheet/office/PDF/HTML outline are document editors, not diagram/drawing surfaces.

## Checks run

- `npm run lint:all` passed (typecheck, ESLint, CSS, arch, cycles, message contracts, docs/specs/acceptance, dead code, encoding).
- Focused Jest 120 tests passed; focused Playwright panel/workbench/Excalidraw/OFK specs passed.
- `FLOW_ACCEPTANCE_CAPTURE=1` captures for spec 281 and affected BPMN/DMN/Form screenshots; `acceptance:verify` passed for 281, 188, 191, 201.
- E2E `src/__tests__/e2e/45-unified-diagram.spec.ts` 4 passed with real `.form` save to disk.
- `flow-reviewer` review and full `npm run gate` run at final HEAD before finish.

## Notes

- Review artifact: `specs/281-diagram-save-treatment/review.md`.
