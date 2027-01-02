# Implementation Plan: diagram-save-treatment

**Spec**: [spec.md](spec.md)
**Created**: 2027-01-02

## Approach

- Add `src/webview/core/panelSave.ts` for shared status labels (`Saved`, `Unsaved`, `Saving…`, `Save failed`, `Conflict`) and reuse `src/webview/utils/shortcutKeys.ts` (`isSaveShortcut`, now ignoring Alt) in the text workbench, Excalidraw and `ModelerPanel`.
- Extract `replaceDocumentText` / `saveDocumentText` from `diagramFileDocumentSync.ts` into `src/editor/textDocumentSave.ts`; both text-diagram files and modeler file editors call it.
- `ModelerPanel.tsx`: track dirty state (reporter callback in file mode; `commandStack.changed` observer in block mode), add file Save commit item + `Saved`/`Unsaved` tag, keep block Cancel/Apply and show `Unsaved` only when dirty. Cmd/Ctrl+S runs `handleSaveFile` in file mode and `handleApply` in block mode.
- Modeler file host: add typed `MODELER_DOCUMENT_SAVE` (`format`, `requestId`, `content`) and `MODELER_DOCUMENT_SAVE_RESULT` (`format`, `requestId`, `ok`, `error?`) to `modelerPayloads.ts`; `ModelerTextEditorProvider` handles save by applying the latest XML and calling `document.save()`, posting success/failure; ui keeps dirty on failure and shows existing `InlineError` with Retry.
- Excalidraw: use shared shortcut/status helpers; extend `DRAWING_DOCUMENT_SAVED` with optional `ok/error`, report write failures from `DrawingFileEditorProvider`, keep dirty and show `applyError`; add block Cmd/Ctrl+S → Apply to note.
- OpenFlowKit canvas: extend `OFK_CANVAS_SAVED` with optional `ok/error`; provider posts ok/error from the injected save callback and `saveCustomDocument`; injected script shows a `Saved`/`Unsaved`/`Saving…`/`Save failed` status pill, disables Save while saving and surfaces the failure reason in its title.
- Text workbench: reuse shared shortcut and status tag helper without changing save/conflict/guard behavior.

## Architecture and contracts

- New webview→host `MODELER_DOCUMENT_SAVE`; new host→webview `MODELER_DOCUMENT_SAVE_RESULT` in `src/shared/payloads/modelerPayloads.ts` and `panelPayloads.ts` spread already covers `MessageType`/payload maps.
- Extend `DRAWING_DOCUMENT_SAVED` and `OFK_CANVAS_SAVED` host→webview payloads with optional `ok`/`error`; no new message types or wire strings for those.
- Runtime boundary unchanged: webview posts typed messages and renders; host owns file writes (`TextDocument`, `CustomDocument`, workspace fs).
- No new settings, feature flags or dependencies.

## Files and layers

- Shared: `src/webview/core/panelSave.ts`, `src/webview/utils/shortcutKeys.ts`, `src/editor/textDocumentSave.ts`, payload files.
- Modelers: `src/webview/components/ModelerPanel.tsx`, `src/editor/modelerPanel.ts`.
- Excalidraw: `src/webview/excalidraw-panel/ExcalidrawApp.tsx`, `src/editor/diagramCustomEditors.ts`.
- OpenFlowKit: `src/editor/openflowCanvasBridge.ts`, `src/editor/openflowCanvasProvider.ts`, `src/editor/handlers/openflowCanvasHandler.ts` (unchanged if signature same).
- Text workbench: `src/webview/text-diagram-workbench/mountTextDiagramWorkbench.ts`.
- Tests: Jest panels/editor, Playwright panel specs + new OFK chrome spec, E2E if needed; acceptance checklist + screenshots; re-verify affected checklists.

## Risks and out of scope

- Modeler file save still depends on VS Code's `TextDocument`; applying the edit then `document.save()` keeps the dirty dot and native Save/Save As in sync. Native File > Save while an async modeler report is still pending is unchanged.
- OpenFlowKit stays an injected HTML topbar (bundled third-party canvas), so it shares semantics/CSS classes but not the React `PanelShell` component.
- `draw.io` remains external; spreadsheet/office/PDF/HTML outline are not diagram/drawing surfaces.
- Existing modeler block screenshots remain visually unchanged when clean because the dirty tag is hidden until edited; file-mode DMN screenshot changes and will be recaptured.
