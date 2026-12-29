# Evidence — spec 249 toolbar-overflow

Branch `spec-249-toolbar-overflow`, base `origin/develop` `42740e0`.

## Planner and unit tests

- `npx jest src/__tests__/webview/shared/tieredModel.test.ts src/__tests__/webview/shared/panelTitle.test.ts src/__tests__/webview/toolbar/overflowModel.test.ts src/__tests__/architecture/panelOverflow.test.ts src/__tests__/webview/ui/uiPanelShell.test.tsx --runInBand`
- Result after flow-review fixes: 6 suites passed, 63 tests passed (`tieredModel` 12, `panelTitle` 3, `overflowModel` 10, architecture 3, `uiPanelShell` 17, `reactPanelShell` 18). The pre-review amendment run was 5 suites / 41 tests.
- Coverage: amended ladder order (labels → fold decorative/secondary → compact essential units → fold standard → fold essential last resort), explicit proof that compact-essential precedes fold-standard and essential-fold is last, decorative non-duplicate filename drops before any control folds (plus DOM test for bounded truncation/tooltip and CSS max-width/ellipsis), `neverFold` essential input units stay visible/compact, file-only triggers hidden and visible triggers never open an empty menu, tiers, atomic units, floor compaction (including reachable compact-hidden actions), 8px hysteresis, commit never folds, per-group gaps, ribbon ranked behaviour unchanged, architecture declared items + banned surface header breakpoints.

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
- Existing acceptance screenshots refreshed and re-verified for surfaces whose production files changed: `specs/001-themes`, `specs/181-visual-uplift`, `specs/183-graph-3d-cinematic`, `specs/188-bpmn-editor-features`, `specs/191-bpmn-context-menu`, `specs/201-dmn-form-panels`, `specs/204-theme-contrast`, `specs/208-evening-mode`, `specs/215-usability-fixes`, `specs/221-graph-2d-return`; review fixes re-verified `001-themes`, `181-visual-uplift`, `204-theme-contrast`, `208-evening-mode`, `215-usability-fixes`.
- **RC rebuild implication**: this branch changes the webview bundles (including the amendment planner order). RC `2026.12.2902` is superseded; a new RC VSIX must be rebuilt at the landed HEAD and pass a clean-profile smoke before any launch decision. Launch remains held; nothing was published.
- **Amendment verification (after `a866135`)**: focused Jest 5 suites / 41 tests passed; full geometry matrix 15 passed at 320/480/600/720/900/1024/1280 after the amended ladder order and PDF long-title harness fix; vendor verdicts 6 passed; `@screenshots` 1 test passed; `npm run lint:all` passed.
- **Flow-review verification (after `63c8b51`)**: one bounded fresh reviewer (`ses_d3d341c30ffe7GH6jk4X5IDSTM`) reviewed `origin/develop...465e55d`; no Critical findings, 3 High + 5 Medium fixed with tests (see `review.md`). Focused Jest 6 suites / **63 passed**; geometry matrix **18 passed** (13 surfaces × 7 widths + compact-width + 300px threshold + 240px essential inputs + focus + smoke subset); vendor **6 passed**; `@screenshots` **1 passed** producing the final 16 PNGs; `cli-diagram-panel.spec.ts` **4 passed**; acceptance refreshed and `lint:acceptance` clean; `npm run lint:all` passed all 22 checks. `review.md` Low findings 10/11 deferred with rationale, Low 9/12 fixed.
- **Flow-review gate**: full `xvfb-run -a npm run gate` passed on clean findings-fixed commit `ae79b9c` (gate stamped it): `build:debug` 6.6s; `lint:all` 34.4s (all 22 checks); `test` 55.3s (886 suites, **9682 passed**, 36 skipped, 3 todo); `test:playwright:smoke` 171.8s (**208 passed**, 1 skipped); `test:e2e:smoke` 204.7s (**13 passed**); `test:visual` 19.8s (**6 passed**, 39 skipped). A first attempt waited ~10 minutes in the shared gate queue behind another lane and was interrupted before running any check; the second attempt completed after queue wait. Final docs-only commit records this result; code is unchanged after the stamp.
- Pre-amendment local `xvfb-run -a npm run gate` passed on clean commit `f371473` (branch code + tests + changelog): `build:debug` 7.1s; `lint:all` 45.0s (all checks, including `lint:acceptance` 16 checklists / 63 complete items); `test` 70.0s (886 suites, 9674 passed, 36 skipped, 3 todo); `test:playwright:smoke` 213.1s (208 passed, 1 skipped); `test:e2e:smoke` 219.4s (13 passed); `test:visual` 21.3s (6 passed, 39 skipped). HEAD was stamped by the gate. After the Kamran-approved amendment (planner order, filename step, tests/spec/ADR), focused tests, the full geometry matrix, the screenshot capture and `npm run lint:all` are rerun green on the amendment commits; the full merged-tree gate remains Pepper's step on the landed tree.
