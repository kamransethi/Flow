# Implementation Plan: usability-fixes

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-24

## Approach

- **Page margins.** Add the three registry entries and thread them through `ExtensionConfig`, `SettingsUpdatePayload`, `webviewSettingsSync` and the Editor settings page; regenerate the schema. A ResizeObserver module (`src/webview/utils/pageMargins.ts`) watches `.editor-paper` and sets `--page-pad-side/top/bottom` when its width exceeds the threshold; `.editor-paper` uses those variables with the current compact padding as fallback.
- **Placeholder.** `emptyPlaceholderClass` returns `is-empty` only for paragraph and heading nodes; `editorPlaceholderText` returns `""` for card nodes.
- **Download page.** Remove the unconditional More-menu entries from the CLI fence card and CLI linked renderer; keep `cliDiagramErrorModel`’s error-card actions.
- **Viewer coverage and UI.** Extend `DiagramViewerKind` and the viewer payload with optional `source`/`filePath`/`editorLabel`; add `DIAGRAM_VIEWER_APPLY`; enable `viewer` for BPMN/DMN/D2/DOT in `diagramFormats.json`; wire viewer actions/double-click through `createRendererCard` and `textDiagramCard.openViewer`; rewrite the viewer viewport as a native scroll container with a grid-centred canvas and shared `View` maths; add the source pane with live preview (Mermaid dist global, OFK/CLI host render messages) and Apply to note relayed to the owning editor webview.
- **Clipping.** Add scrollable, height-capped containers for linked OFK/BPMN/DMN previews in `ofk.css`.
- **SEO.** Rewrite README with keyword-led headings and FAQ, expand listing description/keywords/categories, add docs-site head/OG/canonical metadata and page descriptions, and document the release checklist in `WORKFLOW.md`.
- **Verification.** Jest unit/handler/renderer tests, Playwright viewer/usability/CLI-fence tests, screenshots under the spec’s acceptance folder, `acceptance:verify`, `flow-review` for shared/harness changes, `npm run gate`.

## Architecture and contracts

- New shared message `DIAGRAM_VIEWER_APPLY` (viewer → host → owning editor webview) lives in `diagramViewerPayloads.ts` and both payload maps.
- The viewer panel is a standalone panel host outside `src/editor/handlers/`; it is added to `EXTRA_HANDLER_FILES` so `lint:message-contracts` sees its handlers.
- No new dependency; Mermaid’s viewer live preview reuses `dist/mermaid.min.js` loaded only for Mermaid viewers.
- Apply to note edits the ProseMirror document transactionally in the owning editor webview, preserving undo and save fidelity.

## Files and layers

- Host: `src/editor/diagramViewerPanel.ts`, `src/editor/handlers/diagramViewerHandler.ts`, `src/editor/webviewSettingsSync.ts`.
- Shared: `src/shared/payloads/diagramViewerPayloads.ts`, `src/shared/payloads/panelPayloads.ts`, `src/shared/payloads/settingsPayloads.ts`, `src/shared/diagramFormats.json` (+ generated registry).
- Webview: `src/webview/diagram-viewer-panel/*`, `src/webview/extensions/*`, `src/webview/features/diagramViewerApply.ts`, `src/webview/utils/pageMargins.ts`, `src/webview/core/editorExtensions.ts`, `src/webview/webviewSettings.ts`, `src/webview/settings/pages/editorPage.ts`.
- Docs/config: `README.md`, `package.nls.json`, `package.json`, `docs/site/**`, `harness/docs/WORKFLOW.md`, `harness/checks/lint-message-contracts.js`.
- Tests: `src/__tests__/webview/utils/pageMargins.test.ts`, `src/__tests__/webview/core/editorExtensionsEditing.test.ts`, `src/__tests__/editor/handlers/diagramViewerHandler.test.ts`, `src/__tests__/webview/extensions/textDiagramCardViewer.test.ts`, `src/__tests__/extensions/contentRenderers/embedCardRenderers.test.ts`, Playwright `diagram-viewer.spec.ts`, `usability-fixes.spec.ts`, `cli-diagram-fence.spec.ts`, plus harness pages.

## Risks and out of scope

- Mermaid live preview in the viewer relies on `mermaid.min.js` being present in `dist/`; it is loaded only for Mermaid viewers to avoid weight on other kinds.
- The viewer key stays `document#kind-index`; linked files use the linked-block index so each file gets its own tab.
- Out of scope: viewer for Excalidraw/forms/spreadsheets, source editing of linked files inside the viewer, renaming docs “Flux” copy everywhere.
