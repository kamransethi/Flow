# Implementation Plan: diagram-workbench-refinements

**Spec**: [spec.md](spec.md)
**Created**: 2027-01-02

## Approach

- Rework `mountTextDiagramWorkbench.ts` around the existing `createPanelShell` slots: `leading` gets the source-fold icon button, `primary` carries the `role="status"` pill (header tag styled as `.text-workbench-status`), `export` gets Copy SVG, `actions` gets Edit in IDE (standard, `dropLabel`) and Save/Apply (commit). Drop `.text-workbench-savebar`; keep a slim error banner above the body.
- Reuse `bindSidePanelResizer` from `uiDomPanels.ts` with a 12px `role="separator"` divider between source and preview; source pane width uses `--ui-side-panel-width` fallback + min/max CSS, with `resize: horizontal` removed.
- Add local state for source visibility (`flowTextDiagramSourceVisible`) and zoom (`flowTextDiagramZoom`) in localStorage, following the main editor outline pattern.
- Generalize the existing close guard into a shared unsaved-changes card used by close and inline Edit in IDE (Save/Revert/Cancel); Edit in IDE proceeds by collapsing the pane and posting `TEXT_DIAGRAM_OPEN_SOURCE`. File mode posts directly (edits already mirror into the TextDocument).
- Add `TEXT_DIAGRAM_RELOAD` to `textDiagramPayloads.ts`; handle it in `diagramFileDocumentSync.ts` (read disk, replace document, post update with revision) and `diagramViewerPanel.ts` (find fence body from note, update entry source, post update with revision). Webview conflict card shows Reload from disk/note; document update clears conflict and re-renders.
- Additional UX in the same files: problems become jump buttons selecting the line in the textarea; `render.ts` marks empty source so the workbench shows `createEmptyState` and placeholder; Copy SVG uses `preview.getSvgMarkup()` + `copyToClipboard` with button feedback; Save/Edit tooltips use `modSymbol`.

## Architecture and contracts

- Webview→host: add `TEXT_DIAGRAM_RELOAD` (`Record<string, never>`) to `TextDiagramWebviewToHostPayloads`; existing save/changed/open-source messages unchanged. Host files already in `EXTRA_HANDLER_FILES` for `lint:message-contracts`.
- No new settings, feature flags, dependencies, or capabilities; runtime boundary unchanged (webview posts typed messages only, host owns file/note reads).
- Persistence: two localStorage keys scoped to the workbench webview document; no disk/storage contract change.

## Files and layers

- `src/webview/text-diagram-workbench/mountTextDiagramWorkbench.ts` — toolbar, status, source fold/resizer, Edit in IDE, problems, reload, Copy SVG, empty state.
- `src/webview/text-diagram-workbench/viewportController.ts` — wheel zoom (normalized deltas) + persisted zoom.
- `src/webview/text-diagram-workbench/render.ts` — `empty` failure marker.
- `src/webview/text-diagram-workbench/workbench.css` — toolbar/status/banner, splitter, problem button, folded layout.
- `src/shared/payloads/textDiagramPayloads.ts`, `src/editor/diagramFileDocumentSync.ts`, `src/editor/diagramViewerPanel.ts` — reload message + host handlers.
- Tests: Playwright `diagram-viewer.spec.ts`, `cli-diagram-panel.spec.ts`, `ofk-file-viewer.spec.ts`, `surface-chrome.spec.ts`, `usability-fixes.spec.ts`; Jest `diagramFileDocumentSync.test.ts`, `diagramViewerHandler.test.ts`; E2E `45-unified-diagram.spec.ts`; specs 277/276.

## Risks and out of scope

- Plain wheel now zooms instead of scroll-panning; horizontal wheel still pans, drag/minimap/arrows remain. Trackpad two-finger scroll will zoom.
- Header width on narrow panels: Save pinned `commit`; Edit in IDE/Copy SVG fold through PanelShell overflow (`shell.refreshOverflow()` on changes).
- File-mode Edit in IDE has no save/revert guard by design (250 ms live sync mirrors edits into the TextDocument buffer).
- Cross-tab persistence sync, canvas editors, registry and settings changes are out of scope.
