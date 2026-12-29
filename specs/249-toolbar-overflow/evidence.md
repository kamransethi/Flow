# Evidence — spec 249 toolbar-overflow

Branch `spec-249-toolbar-overflow`, base `origin/develop` `42740e0`.

## Planner and unit tests

- `npx jest src/__tests__/webview/shared/tieredModel.test.ts src/__tests__/webview/shared/panelTitle.test.ts src/__tests__/webview/toolbar/overflowModel.test.ts src/__tests__/architecture/panelOverflow.test.ts --runInBand`
- Result: 4 suites passed, 24 tests passed (tiered planner 9, panelTitle 3, ranked ribbon planner 10, architecture 2).
- Coverage: ladder order (labels before fold, decorative → secondary → standard → essential), tiers, atomic units, floor compaction (including reachable compact-hidden actions), 8px hysteresis, commit never folds, per-group gaps, ribbon ranked behaviour unchanged, architecture declared items + banned surface header breakpoints.

## Geometry matrix (Playwright, bounding boxes)

Command: `FLOW_PW_PORT=4391 npx playwright test src/__tests__/playwright/panel-overflow-geometry.spec.ts --grep @geometry`
Surfaces × pane widths 320 / 480 / 600 / 720 / 900 / 1024 / 1280, long neutral title/filename `Quarterly-Website-Redesign-Launch-Checklist-Final-Review`:

| Surface | 320 | 480 | 600 | 720 | 900 | 1024 | 1280 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| PDF viewer | pass | pass | pass | pass | pass | pass | pass |
| DOCX viewer | pass | pass | pass | pass | pass | pass | pass |
| PPTX viewer (Present commit visible) | pass | pass | pass | pass | pass | pass | pass |
| HTML outline (filter + actions) | pass | pass | pass | pass | pass | pass | pass |
| Graph header | pass | pass | pass | pass | pass | pass | pass |
| Diagram viewer | pass | pass | pass | pass | pass | pass | pass |
| CLI diagram viewer | pass | pass | pass | pass | pass | pass | pass |
| BPMN modeler header | pass | pass | pass | pass | pass | pass | pass |
| DMN modeler header | pass | pass | pass | pass | pass | pass | pass |
| Form modeler header | pass | pass | pass | pass | pass | pass | pass |
| Excalidraw Flow header | pass | pass | pass | pass | pass | pass | pass |
| OFK Flow header | pass | pass | pass | pass | pass | pass | pass |
| XLSX Flow header | pass | pass | pass | pass | pass | pass | pass |

Assertions per width: no two visible header controls overlap; no control clipped outside the header; header `scrollWidth <= clientWidth`; header height constant 48px across widths; every folded action reachable in `⋯` within two clicks; commit labels visible; PDF/DOCX/PPTX page inputs visible, non-empty and ≥30px wide; overflow trigger visible. Focus test: focused `Open as text` folds at 320px → focus moves to `⋯`; menu opens with `aria-expanded=true`; Escape closes and returns focus.

Smoke subset (`@smoke`, PDF at 480px) is included in `npm run gate`; full matrix is runnable by `--grep @geometry`.

## Vendor verdicts at 480px (live harness)

Command: `FLOW_PW_PORT=4391 npx playwright test src/__tests__/playwright/panel-overflow-vendor.spec.ts --grep @vendor`
Method: real harness bundles in headless Chromium at 480×800; measured bounding boxes, viewport overflow and palette entry containment; the Flow `PanelShell` header also passed the same no-overlap/clip check on each surface. Vendor chrome is not Flow-rendered, so ADR 0042 records verdicts rather than folding it.

| Vendor | Live 480px verdict |
| --- | --- |
| IronCalc (XLSX) | Vendor toolbar renders 37 visible buttons; 21 right-side controls (Bold, Italic, Underline, Strikethrough, font/fill colour, borders, conditional formatting, themes, cell styles, alignments, wrap, merge, link, PNG download, grid lines) extend past the 480px viewport and are clipped by the host `overflow: hidden`; `#ironcalc-root` does not scroll (`scrollWidth` 480 = `clientWidth`). Flow header passes. No folding promise (vendor bar). |
| Excalidraw | Vendor top bar renders (`App-top-bar`, width 480) and switches to its compact mobile toolbar island (`App-toolbar--mobile`); page `scrollWidth` 480 = viewport 480, no horizontal overflow; Flow header passes. No folding promise (vendor bar). |
| bpmn-js palette | Palette 94×335px, 14 entries, 0 entries outside palette; all within 480px. Flow header passes. Recorded exception: secondary align/arrange toolbar wraps to 61px height (not the header). |
| dmn-js palette | Palette 48×335px, 7 entries, 0 entries outside palette; all within 480px. Flow header passes. |
| form-js palette | Palette 269×695px, 22 fields, 0 entries outside palette; 3 columns fit within 480px. Flow header passes. |
| OpenFlowKit canvas | OFK file editor preview 222px wide at 480px; SVG canvas scales to 198px inside the preview; view picker fits the preview; Flow header passes. |

## Existing suites and gate

- Focused Jest: planner/title/architecture/shared and modified panel suites passed; full Jest baseline in gate.
- Affected Playwright specs rerun: `office-panel`, `pdf-panel`, `html-outline-panel`, `graph-webview`, `surface-chrome`, `cli-diagram-panel`, `diagram-viewer`, `excalidraw` (129 tests: all pass after updating the PDF narrow-pane expectation to the shared two-click `⋯` contract).
- Existing acceptance screenshots refreshed and re-verified for surfaces whose production files changed: `specs/001-themes`, `specs/181-visual-uplift`, `specs/183-graph-3d-cinematic`, `specs/188-bpmn-editor-features`, `specs/191-bpmn-context-menu`, `specs/201-dmn-form-panels`, `specs/215-usability-fixes`, `specs/221-graph-2d-return`.
- Local `xvfb-run -a npm run gate` passed on clean commit `f371473` (branch code + tests + changelog): `build:debug` 7.1s; `lint:all` 45.0s (all checks, including `lint:acceptance` 16 checklists / 63 complete items); `test` 70.0s (886 suites, 9674 passed, 36 skipped, 3 todo); `test:playwright:smoke` 213.1s (208 passed, 1 skipped); `test:e2e:smoke` 219.4s (13 passed); `test:visual` 21.3s (6 passed, 39 skipped). HEAD was stamped by the gate. The final commit adds only this evidence, cost and handoff notes; Pepper re-runs flow-review and the full gate on the merged tree.
