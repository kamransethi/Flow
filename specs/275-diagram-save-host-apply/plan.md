# Implementation Plan: diagram-save-host-apply

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-31

## Approach

- External linked content stops opening the block panel: `LinkedContentNode` posts the existing `OPEN_FILE_LINK` message with the relative path; `openFileLinkTarget` uses `vscode.openWith` with the Flow file-editor view type in the active column, so edits save through VS Code's native document model and the existing watcher refreshes the preview.
- Inline blocks pass a fence origin (`index` among same-format fences + original `body`) with the open message. Panels open in `ViewColumn.Active`; on Apply the host locates the matching fence in the note `TextDocument` and replaces only its body with a `WorkspaceEdit` inside `enqueueDocumentEdit`, using the same guard idea as `ofkFenceCanvas`.
- Failure/conflict returns a panel save-result message; the panel stays open and shows the existing `PanelStatus`/`InlineError` error UI. Mermaid conversion keeps its beside webview round trip.

## Architecture and contracts

- `src/shared/markdownCodeRanges.ts`: add ranged fence parsing and a guarded locator (pure, host+webview safe).
- New host helper `src/editor/diagramFenceApply.ts`; shared pure preview helpers for drawing/BPMN/DMN content composition.
- Add optional `origin` to `OPEN_EXCALIDRAW_EDITOR` / `MODELER_OPEN`; add panel save-result host→panel message types to `excalidrawPayloads.ts` / `modelerPayloads.ts` and `panelPayloads.ts`.
- Reuse `DocumentSync` queue via `enqueueDocumentEdit`; no new storage.

## Files and layers

- Host: `src/editor/diagramFenceApply.ts`, `handlers/excalidrawHandler.ts`, `handlers/modelerHandler.ts`, `modelerPanel.ts`, `utils/linkNavigation.ts`, `core/graph/graphFileTypes.ts`.
- Webview: `LinkedContentNode.ts`, content renderers, `ExcalidrawApp.tsx`, `ModelerPanel.tsx`.
- Shared: `markdownCodeRanges.ts`, `flowPreview.ts`, `excalidrawSnapshot.ts`, message types/payloads.
- Tests: shared locator, host fence apply, handler success/failure/concurrency, React error status, link navigation, linked-card routing.

## Risks and out of scope

- A host edit while the note webview is visibly open beside it reaches the webview's external-update path; normal full-width flow disposes the note webview so it reloads cleanly from the TextDocument. The review-bar edge is not changed here.
- Apply marks the note dirty; it does not auto-save. `/canvas` creation and non-diagram panels stay as they are.
- OFK fence canvas already applies host-side from `ofkFenceCanvas.ts`; untouched.
