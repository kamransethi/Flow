# Review — evening-mode (spec 208)

## Reviewed scope

- Branch `evening-mode`, base SHA `6ec57ac` (develop at branch start; develop's
  `46c33cf` was merged in `65fe484` afterwards). Reviewed commits:
  `3980fd9` (feature), `8518bd3` (first review fixes), `6160c7e` (OpenFlowKit
  canvas bridge fix), `65fe484` (develop merge), `8a64c1d` (ADR renumber to
  0036 after develop's concurrent ADR 0035).
- Fresh bounded reviewer subagent (`general`,
  session `ses_d6059e63dffeeN2DDzJVV6hA8H`) with the spec, plan and ADR 0036;
  findings only, no edits. A second short round reviewed the fix commit.
- Files inspected: the full diff and the connected files around mode mapping,
  host HTML builders, settings/broadcast/bridge contracts, webview theme
  runtime, overlay builders and call sites, Mermaid/OFK/emoji scope consumers,
  Excalidraw panel, status bar and the touched tests.

## Findings and resolutions

| Severity | Finding | Resolution |
| --- | --- | --- |
| High | `src/features/home/flowHomeHtml.ts`, `src/features/skillsLibraryHtml.ts`, `src/editor/pdf/pdfPanelHtml.ts`, `src/editor/office/officePanelHtml.ts`, `src/editor/diagramViewerPanel.ts`, `src/editor/htmlOutlinePanelHtml.ts` narrowed `init.theme` with `toFlowTheme(theme)`. In Evening the webview then called `initFlowTheme("light")` and overwrote the dark chrome with Daylight. `src/editor/openflowCanvasProvider.ts` narrowed the mode for the third-party canvas the same way. | Fixed in `8518bd3`: all builders pass the full mode via `toFlowThemeMode` (init interfaces widened to `FlowThemeMode`); `openflowCanvasProvider` passes the resolved chrome theme (`chromeThemeFor(toFlowThemeMode(...))`) because the third-party OpenFlowKit canvas consumes two-state chrome and stays dark in Evening. New test asserts the PDF panel init carries `"evening"` and dark chrome attrs. |
| Medium | `src/webview/extensions/CommandRegistry.ts:88` — workspace file/image link picker appended to `document.body` with no origin scope. | Fixed in `8518bd3`: `applyThemeScope(container, editor?.view?.dom ?? null)` after append. |
| Medium | `src/webview/features/keyboardShortcuts.ts:61` → `src/webview/core/blockMenu.ts` — point-anchored block handle menu and Insert catalogue (keyboard mod+.) skipped the origin copy. | Fixed in `8518bd3`: `FloatOptions.themeOrigin` restored on `showFloating` (point anchors only; element anchors still copy from the anchor); block menu passes `editor.view.dom` for both `createPopover` (catalogue) and `openMenu` (handle). New test asserts both menus get the editor's content scope. |
| Low | `src/webview/extensions/contentRenderers/ofkRenderer.ts:70` — detached-card fallback picks the first `[data-flow-content]`. | Accepted, deferred: the editor webview has exactly one content scope today (`.editor-paper`); promoting a multi-scope surface must thread its own scope. Recorded in ADR 0036 consequences. |
| Low | `src/webview/graph-panel/graphWebview.ts:69` + `src/webview/shared/flowStatusbar.ts:344` — the locked-dark graph runs `applyFlowMode("dark")` and reports mode "dark". | No change: the graph status bar omits both theme controls (`showThemeControls: false`, `src/webview/graph-panel/graphWebview.ts:351`), so no wrong label or cycle is user-visible; the always-dark graph is intentionally chrome-dark in all modes. |
| Low | `scripts/generate-phosphor-chrome-icons.js` formatting churn around the one added `sun-horizon` line. | Fixed in `6160c7e`: diff against base is a single added line; `lint:phosphor-icons` green. |
| Low (re-review) | `src/editor/openflowCanvasBridge.ts:94` mapped live `FLOW_THEME_UPDATE` modes with a two-state check, so Evening updates would flip the OpenFlowKit canvas chrome to light. | Fixed in `6160c7e`: the injected listener treats `"evening"` as dark chrome; test added in `src/__tests__/editor/openflowCanvasBridge.test.ts`. |

## Tests run

- Focused Jest: `flowTheme`, `flowThemeHtml` (shared + editor), `flowThemePresets`,
  `themeSetting`, `themeMigration`, `settingsRegistry`, `flowThemeBroadcaster`,
  activation `flowTheme`, `flowChromeHandler`, `editorChrome`, `uiContextMenu`,
  `contextMenuSections`, `auxMoreMenu`, `mermaid-color-scheme`,
  `mermaid-nodeview-editing`, `blockMenu`, `openflowCanvasBridge` — all green.
- Playwright `src/__tests__/playwright/themes.spec.ts`: 14 passed (includes
  the new Evening preset-token, origin-scoped menu, mode cycle and
  persistence test).
- Matched E2E `src/__tests__/e2e/07-mermaid.spec.ts`: 3 passed (includes the
  Evening paper-token case).
- Mockup/acceptance for `specs/208-evening-mode`: 2 rows verified with fresh
  screenshots and production-surface hashes; affected existing checklists
  (001-themes, 181-visual-uplift, 184-graph-2d-renderer,
  188-bpmn-editor-features, 191-bpmn-context-menu) re-verified;
  `lint:acceptance` OK (10 checklists, 39 complete items).
- `npm run gate` on the final committed HEAD (recorded in the branch state).

## Gate follow-ups

- The visual tier caught the Mermaid `neutral` dark preset losing its
  grayscale palette: reading `--mermaid-*` tokens from the content scope
  shadowed the scheme-keyed tokens declared on `<html>`. Fixed in `e93a70a`:
  content scopes mirror `data-mermaid-color-scheme`, and the Mermaid config
  reads preset palette tokens from the scope only when the scope carries the
  scheme (root otherwise).
- Two visual baselines changed intentionally and were regenerated: the
  component gallery light snapshot (new `sun-horizon` icon in the icon
  gallery) and the settings panel snapshot (three-option Mode select).
  `npm run test:visual` passes 44/44.
- The first gate Jest run flagged six suites whose exact-string or mock
  expectations predated the mode attribute and the scope-aware OFK request;
  aligned in `153b91e`, with a legacy `data-theme` fallback in `getFlowMode`.

## Residual risk

- Only the Markdown `.editor-paper` and the Excalidraw widget are light
  content in Evening; other panels stay dark by decision. A future panel
  promoted to content must mark its scope, pass its element to imperative
  colour readers and replace root-anchored dark CSS selectors.
- A stored `"evening"` value read by an older Flow version degrades to
  Daylight.
- Transient overlays keep the scope they opened with across a live theme
  switch (accepted).
