# Frame acceptance — usability-fixes

Spec: specs/215-usability-fixes/spec.md
Mockup: specs/215-usability-fixes/usability-mockup.html
Manifest: specs/215-usability-fixes/acceptance/usability-fixes.frames.json
Created: 2026-12-24

| Frame / menu | Owning production surface | Concrete change | Test / check | Fresh screenshot | Status |
| --- | --- | --- | --- | --- | --- |
| wide-page-margins | `src/webview/utils/pageMargins.ts`, `src/webview/editorChrome.css`, `src/config/settingsRegistry.ts`, `src/webview/settings/pages/editorPage.ts` | Pages wider than the configured threshold get roomy side and top/bottom margins from three new settings | `npx playwright test src/__tests__/playwright/usability-fixes.spec.ts` | `specs/215-usability-fixes/acceptance/usability-fixes/wide-page-margins.png` | complete |
| diagram-viewer | `src/webview/diagram-viewer-panel/diagramViewerApp.ts`, `src/webview/diagram-viewer-panel/diagram-viewer.css`, `src/editor/diagramViewerPanel.ts` | Viewer gets native scrollbars, zoom/fit controls and an Edit source pane with Cancel and Apply to note | `npx playwright test src/__tests__/playwright/diagram-viewer.spec.ts` | `specs/215-usability-fixes/acceptance/usability-fixes/diagram-viewer.png` | complete |
| card-placeholder | `src/webview/core/editorExtensions.ts`, `src/webview/extensions/contentRenderers/dmnRenderer.ts` | Only paragraph and heading textblocks receive the placeholder class, so cards never show “Type / for blocks” | `npx playwright test src/__tests__/playwright/usability-fixes.spec.ts` | `specs/215-usability-fixes/acceptance/usability-fixes/card-placeholder.png` | complete |
| cli-error-download | `src/webview/extensions/cliDiagram.ts`, `src/webview/extensions/contentRenderers/cliDiagramRenderer.ts`, `src/webview/shared/cliDiagramInstall.ts` | Download page appears only on the missing-CLI error card, never in a rendered card’s More menu | `npx playwright test src/__tests__/playwright/cli-diagram-fence.spec.ts` | `specs/215-usability-fixes/acceptance/usability-fixes/cli-error-download.png` | complete |

## Required items

### wide-page-margins

- [x] Wide page margins: `.editor-paper` gets `data-page-margins="wide"` and 96px side / 64px top and bottom padding when the page is wider than the threshold
- [x] ADR 0009 — Agent documentation, recipes and doc lints: sample wide page renders the heading and body inside the roomy margins

### diagram-viewer

- [x] Diagram viewer tab: viewer shows the drawing in a scrollable viewport with native horizontal and vertical scrollbars at 100%
- [x] Zoom out: zoom-out button in the panel header
- [x] 100%: zoom readout button opens zoom presets
- [x] Zoom in: zoom-in button in the panel header
- [x] Fit to window: fit button resets scale and scroll
- [x] Edit source: button opens the source pane with the diagram source
- [x] Cancel: button closes the source pane and restores the original drawing
- [x] Apply to note: button posts the edited source to the owning editor webview

### card-placeholder

- [x] Selected card without placeholder overlay: selected DMN card has no `.is-empty` element and no “Type / for blocks” text over its header

### cli-error-download

- [x] Download page only in the missing-CLI error: rendered CLI card’s More menu has no Open download page entry
- [x] Check again: error card offers Check again which rechecks the CLI
- [x] Open download page: error card offers Open download page which opens the tool docs
