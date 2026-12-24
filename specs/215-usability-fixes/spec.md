# Feature Specification: usability-fixes

**Mockup**: `specs/215-usability-fixes/usability-mockup.html`
**Spec**: `215-usability-fixes`
**Created**: 2026-12-24
**Status**: In progress
**Workflow**: mockup-frames

## Sections

- Understanding
- Approaches considered
- Problem
- Frame requirements
- Decisions
- Behaviour
- Design
- Requirements
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: Fix six usability issues together: roomier configurable margins on wide pages; SEO-optimized README, Marketplace listing and docs site metadata; double-click opens every diagram card in a scrollable diagram viewer tab; selected cards no longer show the “Type / for blocks” placeholder over their header; the viewer gains horizontal/vertical scrollbars, zoom and a source pane with Apply to note; and “Open download page” appears only on the missing-CLI error card.
- **Scope**: three new page-margin settings and their webview/CSS application; viewer coverage for Mermaid, OpenFlowKit (fence and linked `.ofk`), D2, Graphviz DOT, BPMN and DMN; viewer scrollbars, zoom presets/fit, source pane with live preview, Apply to note and Open editor for linked files; placeholder class restricted to paragraph and heading textblocks; download-page action removed from CLI card More menus; README, `package.nls.json`/`package.json` listing fields, docs-site head/OG/canonical metadata and a release SEO checklist; linked OFK/BPMN/DMN previews scroll inside their card instead of clipping.
- **Assumptions / exclusions**: Excalidraw drawings, forms and spreadsheets keep their existing editors; linked files open their own file editors from the viewer rather than editing source in the viewer; viewer source live preview covers Mermaid, OpenFlowKit, D2 and Graphviz DOT; the page-margin threshold measures the page card width (default 1000px) so a typical 1400px pane triggers the roomy margins while a ~970px pane keeps the compact ones; the owner's pre-existing uncommitted changes (README/media, LM duplicate guard, ADR 0009) are folded into this branch.
- **Confirmed paraphrase (owner, 2026-12-24)**: threshold + Y + Z settings for wide page margins; all diagram cards open the viewer; viewer source pane with Apply to note; README + Marketplace listing + docs meta SEO scope; include the dirty develop changes in this work.

## Approaches considered

- **Page margins** — CSS variables set by a small ResizeObserver module on `.editor-paper` (`src/webview/utils/pageMargins.ts`) comparing the page width to `flow.pageMarginThreshold`, setting `--page-pad-side/top/bottom` to the wide values. Chosen over container queries (cannot read the card's own width) and over always-wide `clamp()` padding (does not keep the narrow layout the owner called perfect).
- **Diagram viewer coverage** — reuse the existing viewer tab (spec 170) and extend `DiagramViewerKind` and the `OPEN_DIAGRAM_VIEWER` payload with optional `source`, `filePath` and `editorLabel`; cards emit the same `diagram:open-viewer` event through a shared `createRendererCard` viewer option (toolbar action + double-click) and `textDiagramCard.openViewer(svg, source)`. Chosen over a second viewer or per-renderer copies.
- **Viewer pan/scroll** — make the viewport a native scroll container with a grid-centred canvas, deriving the existing `View` model from scroll offsets so minimap/fit maths stay shared; drag adjusts `scrollLeft/scrollTop`. Chosen over a custom overlay scrollbar.
- **Apply to note** — viewer posts `DIAGRAM_VIEWER_APPLY`; the host relays it to the owning editor webview, whose new `features/diagramViewerApply.ts` replaces the nth diagram node's text content through a ProseMirror transaction. Chosen over writing the file directly (keeps undo, dirty state and save fidelity).
- **Viewer live preview** — Mermaid renders with the dist `mermaid.min.js` global loaded only for Mermaid viewers; OFK and CLI diagrams post the existing host render messages handled by the viewer panel (reusing `renderOfk`-equivalent engine call and `replyCliDiagramRender`).
- **Placeholder** — `emptyNodeClass` becomes `emptyPlaceholderClass({ node })` returning `is-empty` only for `paragraph` and `heading`, and `editorPlaceholderText` returns `""` for card nodes. Chosen over CSS-only scoping because it also removes the misleading `data-placeholder` attribute.
- **Download page** — delete the unconditional More-menu entries in `cliDiagram.ts` and `cliDiagramRenderer.ts`; keep the error-card action in `cliDiagramInstall.ts`.
- **SEO** — rewrite README with keyword-rich H1/intro/FAQ, expand `package.nls.json` description and `package.json` keywords/categories, add VitePress `head`/`transformHead` metadata and page `description` frontmatter, and document the checklist under `WORKFLOW.md § Releasing`.

## Problem

Wide pages keep a fixed 32px side padding so text looks cramped on large panes; double-clicking linked diagrams or D2/DOT cards does not open the diagram viewer and large linked OFK/BPMN/DMN drawings are clipped by `overflow: hidden`; empty card textblocks receive Tiptap’s `is-empty` placeholder so “Type / for blocks” paints over the card header; the viewer is read-only and has no scrollbars; rendered D2/Graphviz cards always show “Open download page” in More even when the CLI works; and the README, Marketplace listing and docs site lack search-oriented titles, descriptions, keywords and structured metadata.

## Frame requirements

### wide-page-margins

Mockup frame: `wide-page-margins`

Required elements from the mockup:

- Wide page margins
- ADR 0009 — Agent documentation, recipes and doc lints

Production mapping and design decisions: `.editor-paper` padding uses `--page-pad-*` variables; `pageMargins.ts` sets them when the card is wider than `flow.pageMarginThreshold`; three settings appear in Settings → Editor. Screenshot: `specs/215-usability-fixes/acceptance/usability-fixes/wide-page-margins.png`.

### diagram-viewer

Mockup frame: `diagram-viewer`

Required elements from the mockup:

- Diagram viewer tab
- Zoom out
- 100%
- Zoom in
- Fit to window
- Edit source
- Cancel
- Apply to note

Production mapping and design decisions: `diagramViewerApp.ts` viewport is a native scroll container with drag pan, ctrl-wheel zoom, zoom presets, fit and minimap; source pane with live preview for inline Mermaid/OFK/D2/DOT; Apply to note posts `DIAGRAM_VIEWER_APPLY`; linked files show Open editor. Screenshot: `specs/215-usability-fixes/acceptance/usability-fixes/diagram-viewer.png`.

### card-placeholder

Mockup frame: `card-placeholder`

Required elements from the mockup:

- Selected card without placeholder overlay

Production mapping and design decisions: `emptyPlaceholderClass` restricts `is-empty` to paragraph/heading; `editorPlaceholderText` returns empty for cards. Screenshot: `specs/215-usability-fixes/acceptance/usability-fixes/card-placeholder.png`.

### cli-error-download

Mockup frame: `cli-error-download`

Required elements from the mockup:

- Download page only in the missing-CLI error
- Check again
- Open download page

Production mapping and design decisions: More-menu entries removed from CLI fence and linked renderers; `cliDiagramErrorModel` keeps Open download page + Check again on `not-installed` only. Screenshot: `specs/215-usability-fixes/acceptance/usability-fixes/cli-error-download.png`.

## Decisions

- Add `flow.pageMarginThreshold` (default 1000), `flow.pageMarginWideSide` (default 96) and `flow.pageMarginWideTop` (default 64) to `SETTINGS_REGISTRY`, `ExtensionConfig`, `SettingsUpdatePayload`, `webviewSettingsSync` and the Editor settings page.
- Extend `DiagramViewerKind` to `mermaid | ofk | d2 | dot | bpmn | dmn`; add optional `source`, `filePath`, `editorLabel` to `OPEN_DIAGRAM_VIEWER`; add `DIAGRAM_VIEWER_APPLY` in both directions.
- Viewer panel handles `OFK_RENDER`, `CLI_DIAGRAM_RENDER`, `CLI_DIAGRAM_OPEN_DOCS`, `DIAGRAM_VIEWER_APPLY` and relies on the shared link pre-pass for `OPEN_FILE_LINK`.
- Linked renderer cards gain `viewer` through `createRendererCard` (toolbar “Open in diagram viewer” + double-click; `requestOpenEditor` marks its synthetic dblclick so it still opens the editor).
- `ExternalRenderContext.diagramIndex` is computed once in `LinkedContentNode` via `linkedDiagramIndex`.

## Behaviour

| Trigger | Result |
| --- | --- |
| Page card wider than `pageMarginThreshold` | Side padding becomes `pageMarginWideSide`, top and bottom become `pageMarginWideTop` |
| Page card at or below threshold | Compact CSS margins stay |
| Double-click a diagram card or click Open in diagram viewer | Viewer tab opens with the SVG snapshot (and source/file info) |
| Viewer at 100% on a large drawing | Native horizontal and vertical scrollbars; drag pans; zoom presets/fit work |
| Edit source in viewer (inline diagram) | Source pane opens; edits re-render live; Apply to note updates the note block; Cancel restores |
| Open editor in viewer (linked file) | Linked file opens in its Flow editor/modeler |
| Empty linked/card textblock | No `is-empty` class, no placeholder text over the card |
| Missing CLI | Error card shows Check again and Open download page |
| Rendered CLI card More menu | No Open download page entry |

## Design

Reuses shared tokens, `PanelShell` header slots, `createInlineError`, `createTextarea`, `createButton`, `createIconButton`, `openMenu` and the existing viewer minimap. No new shared component; viewer CSS keeps token-only spacing/colour.

## Requirements

- **FR-001**: Three settings (`pageMarginThreshold`, `pageMarginWideSide`, `pageMarginWideTop`) are registered, generated into `package.json`, synced to the webview and editable in Settings → Editor.
- **FR-002**: `.editor-paper` uses wide side and top/bottom padding when its width exceeds the threshold and the compact margins otherwise.
- **FR-003**: README, `package.nls.json` description, `package.json` keywords/categories, docs-site metadata (`head`/`transformHead`/frontmatter descriptions) and a release SEO checklist are in place.
- **FR-004**: Mermaid, OpenFlowKit (fence and linked `.ofk`), D2, Graphviz DOT, BPMN and DMN cards open the diagram viewer on double-click and via a toolbar action.
- **FR-005**: The viewer has native horizontal/vertical scrollbars, drag pan, wheel zoom, zoom presets, fit, minimap and keyboard controls; inline source diagrams offer Edit source with live preview, Cancel and Apply to note; linked files offer Open editor.
- **FR-006**: Placeholder decorations apply only to paragraph and heading textblocks; empty cards show no placeholder class or text.
- **FR-007**: “Open download page” appears only on the missing-CLI error card, never in a rendered CLI card’s More menu.
- **FR-008**: Large linked OFK, BPMN and DMN previews scroll inside their card instead of being clipped.

## Acceptance criteria

- **AC-001** (FR-001, FR-002): `pageMargins.test.ts`, `settingsRegistry.test.ts` and the `wide-page-margins` Playwright test prove the settings, threshold rule and applied padding.
- **AC-002** (FR-003): `lint:docs`, `npm run docs:build` and the SEO checklist in `WORKFLOW.md` cover README/Marketplace/docs metadata.
- **AC-003** (FR-004, FR-005, FR-008): `diagramViewerHandler.test.ts`, `textDiagramCardViewer.test.ts`, `embedCardRenderers.test.ts`, `diagram-viewer.spec.ts` and `usability-fixes.spec.ts` prove viewer coverage, scrollbars, source pane and Apply to note.
- **AC-004** (FR-006): `editorExtensionsEditing.test.ts` and `usability-fixes.spec.ts` prove cards get no placeholder overlay.
- **AC-005** (FR-007): `cli-diagram-fence.spec.ts` and `cliDiagramInstall.test.ts` prove the download page lives only on the missing-CLI error card.

## Out of scope

- Excalidraw drawings, forms and spreadsheets in the viewer.
- Editing linked files’ source inside the viewer.
- Renaming the docs-site “Flux” wording across all pages.
- Tag pinning or new release automation.

## Testing

- Jest: settings registry, page margins, placeholder, viewer handler, card/renderer tests.
- Playwright: `diagram-viewer.spec.ts`, `usability-fixes.spec.ts`, `cli-diagram-fence.spec.ts`, plus visual snapshots via `npm run test:visual`.
- Acceptance: `npm run acceptance:verify -- specs/215-usability-fixes/acceptance/usability-fixes.md`.
- `flow-review` (shared payloads + harness change), then `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `src/config/settingsRegistry.ts`, `src/config/extensionConfig.ts`, `src/shared/payloads/settingsPayloads.ts`, `src/editor/webviewSettingsSync.ts`, `src/webview/settings/pages/editorPage.ts` | Page-margin settings |
| `src/webview/utils/pageMargins.ts`, `src/webview/webviewSettings.ts`, `src/webview/utils/editorMeta.ts`, `src/webview/editorChrome.css` | Wide page margin application |
| `src/shared/payloads/diagramViewerPayloads.ts`, `src/shared/payloads/panelPayloads.ts`, `src/shared/diagramFormats.json`, `src/shared/diagramRegistry.generated.ts` | Viewer kinds, apply message, viewer flags |
| `src/editor/diagramViewerPanel.ts`, `src/editor/handlers/diagramViewerHandler.ts` | Viewer host panel and handler |
| `src/webview/diagram-viewer-panel/*` | Viewer app, source live render, CSS |
| `src/webview/extensions/textDiagramCard.ts`, `mermaid.ts`, `ofk.ts`, `cliDiagram.ts`, `LinkedContentNode.ts`, `contentRenderers/*` | Card viewer entry points and linked renderers |
| `src/webview/features/diagramViewerApply.ts`, `src/webview/features/index.ts` | Apply to note in the owning editor webview |
| `src/webview/core/editorExtensions.ts` | Placeholder restriction |
| `src/webview/extensions/ofk.css` | Linked diagram scroll containers |
| `README.md`, `package.nls.json`, `package.json`, `docs/site/.vitepress/config.mts`, `docs/site/index.md`, docs page frontmatter, `harness/docs/WORKFLOW.md` | SEO |
| `harness/checks/lint-message-contracts.js` | Scan the viewer panel handler |
| `src/__tests__/**`, `specs/215-usability-fixes/**` | Tests, mockup, acceptance evidence |
