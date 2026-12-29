# Review — Spec 249 toolbar-overflow

- **Scope reviewed**: branch `spec-249-toolbar-overflow`, base `origin/develop` `42740e0`, reviewed diff `origin/develop...465e55d` (118 files; source under `src/webview/`, tests, ADR/spec/evidence; binary screenshots excluded from line review). Resolution fixes landed in `63c8b51`.
- **Reviewer**: one bounded fresh general subagent (`ses_d3d341c30ffe7GH6jk4X5IDSTM`, read-only, no nested agents), per `.agents/skills/flow-review/SKILL.md`.
- **Files inspected**: `src/webview/core/panelOverflow.ts`, `src/webview/shared/overflow/{ranked,tiered}Model.ts`, `src/webview/shared/panelTitle.ts`, `src/webview/components/PanelShell.tsx`, `src/webview/core/uiDomPanels.ts`, `src/webview/shared/ui/panel.css`, all Wave 1 surface item declarations (`pdfHeaderItems.ts`, `officeChrome.ts`, `SpreadsheetApp.tsx`, `HtmlOutlineApp.tsx`, `graphHeaderItems.ts`, `diagramViewerApp.ts`, `cli-diagram-panel/index.ts`, `BpmnApp.tsx`, `DmnApp.tsx`, `FormApp.tsx`, `ModelerPanel.tsx`, `ExcalidrawApp.tsx`, `ofkFileEditor.ts`), tests (`tieredModel.test.ts`, `panelTitle.test.ts`, `panelOverflow.test.ts`, `uiPanelShell.test.tsx`, `reactPanelShell.test.tsx`, `panel-overflow-geometry.spec.ts`, `cli-diagram-panel.spec.ts`), ADR 0042, spec/plan/evidence.
- **Focused evidence before review**: focused Jest 5 suites / 41 tests; Playwright geometry matrix 15 passed; vendor 6 passed; `@screenshots` 12 PNGs; `npm run lint:all` passed. Earlier full gate passed on `f371473`.

## Findings and resolutions

| Severity | Finding | Resolution |
| --- | --- | --- |
| High | Folded slot containers stayed visible while the planner modelled them as gone: empty slots kept padding/margin/borders and dangling separators, so a row could be ~29px wider than the plan near thresholds. | `src/webview/core/panelOverflow.ts` now hides item slots whose declared wrappers are all folded/shed (title/overflow keep their own rules) and toggles `ui-overflow-slot-empty`; CSS hides the class. `panel-overflow-geometry.spec.ts` flags any visible empty slot in every matrix width and adds a 300px threshold test. |
| High | Surface compact widths were dead CSS due to cascade layers: shared compact input width in `@layer overrides` beat surface 96px/120px rules in `@layer features`, shrinking compact filters/searches to ~3ch. | `src/webview/shared/ui/panel.css` moves the shared compact-input floor to `@layer features` so surface compact widths win (same-layer order), retained page-input floor; added Playwright check that compacted HTML filter is 90–110px and graph search 110–140px at narrow width. |
| High | Dead `⋯` trigger on file-only headers (OFK, Excalidraw file mode, XLSX error state): trigger visible because of `hasFile`/decorative info but menu opened empty. | Trigger visibility in `PanelShell.tsx`, `uiDomPanels.ts` and `panelOverflow.ts` now counts only menu-capable declarations (`tier !== "commit" && !hideInMenu`) plus auxiliary entries; file-only headers hide the trigger. When foldable actions exist but none are folded, the menu lists those foldable actions so the trigger is never dead. Tests: DOM/React file-only trigger hidden, DOM fallback menu non-empty, geometry OFK expects hidden trigger, reachability opens the menu at every visible width and requires non-empty items. |
| Medium | Folded essential inputs were unreachable: selecting Page number / Find node / Filter fields from `⋯` tried to focus a hidden input. | `neverFold` on essential input declarations (PDF/Office page input, graph search, HTML filter) freezes their whole atomic unit from folding while still compacting; planner unit test proves neverFold unit stays visible and compacts; Playwright 240px test asserts PDF/Office page inputs, graph search and HTML filter stay visible and focusable with geometry clean. |
| Medium | CLI diagram `Edit source` replaced `toggle.textContent`, destroying the `.ui-button-label` span so `dropLabel` stopped working after first toggle. | `src/webview/cli-diagram-panel/index.ts` updates only the `.ui-button-label` child; `cli-diagram-panel.spec.ts` asserts the label span remains and reads `Show preview only` after toggling. |
| Medium | Diagram viewer Fit button removed without authorization/inventory: spec FR-003 only covered Office and inventory omitted it. | Restored `Fit to window` (`fit` slot, `standard`, zoom menu group) in `diagramViewerApp.ts`; geometry test asserts it is visible; spec inventory updated to list it; refreshed `specs/215-usability-fixes` acceptance screenshot/evidence. |
| Medium | Full `npm run gate` was not rerun after the amendment commits (`a866135` changed production source); only focused tests/geometry/lint were green. | Full `xvfb-run -a npm run gate` rerun on the findings-fixed committed tree (see gate result below / evidence); final docs-only commit records it. |
| Medium | Geometry reachability tests missed dead triggers and fold reachability; OFK/Excalidraw required a visible trigger. | `panel-overflow-geometry.spec.ts` now checks trigger opens a non-empty menu whenever visible (using the fallback for all-visible foldable actions), checks OFK expects hidden trigger, adds empty-slot, 300px threshold, compact-width and 240px essential-input tests. |
| Low | Architecture guard only checked the word `items` anywhere (comments could false-pass). | `panelOverflow.test.ts` now requires an actual `items` prop/option (`items\s*[=:]`). |
| Low | DOM PanelShell controllers are not destroyed by DOM panel apps (window/theme/observer listeners until webview unload). | Deferred with rationale: VS Code tears down the webview; teardown changes across PDF/diagram/CLI/OFK panels are riskier than the low leak, revisit if a panel root is reused outside webview unload. |
| Low | HTML outline slide nav lost its `role="group" aria-label="Slides"` landmark; dead `.ho-slide-nav` CSS remained. | Removed dead `.ho-slide-nav` CSS. Landmark deferral: Previous/Next buttons and live position label remain individually labelled; wrapping split overflow items in a group would conflict with the flat declared-item contract, revisit with Wave 3 ribbon accessibility. |
| Low | ADR/FR-005 said remeasure on zoom/UI-scale while implementation did not and Wave 3 deferred it. | ADR 0042 and spec FR-005 now state font/theme/label remeasure and explicitly defer zoom/UI-scale remeasure to Wave 3. |

No Critical findings; no security or data-loss defects were found.

## Fix verification

- Focused Jest after fixes (`63c8b51`): 6 suites / **63 passed** (`tieredModel` 12, `panelTitle` 3, `overflowModel` 10, architecture 3, `uiPanelShell` 17, `reactPanelShell` 18).
- Playwright geometry matrix after fixes: **18 passed** (13 surfaces × 7 widths + compact-width + 300px threshold + 240px essential inputs + focus + `@smoke`).
- Vendor verdicts rerun: **6 passed**; `@screenshots` rerun: **1 passed**, 16 PNGs (PDF/DOCX/PPTX/XLSX long-path at 320/480/720/1280), XLSX 4 visually inspected; `cli-diagram-panel.spec.ts` **4 passed**.
- `npm run lint:all`: passed after fixes (full gate result below).
- Acceptance hashes refreshed and `lint:acceptance` clean after surface changes (`specs/001-themes`, `181-visual-uplift`, `204-theme-contrast`, `208-evening-mode`, `215-usability-fixes`).

## Gate

Full `xvfb-run -a npm run gate` was rerun on the findings-fixed clean tree `ae79b9c` (after queue wait) and **passed**, stamping that HEAD: `build:debug` 6.6s; `lint:all` 34.4s (all 22 checks); `test` 55.3s (**886 suites, 9682 passed**, 36 skipped, 3 todo); `test:playwright:smoke` 171.8s (**208 passed**, 1 skipped); `test:e2e:smoke` 204.7s (**13 passed**); `test:visual` 19.8s (**6 passed**, 39 skipped). The final docs-only commit records these results; no production code changed after the stamp.

## Residual risk

- Vendor bars remain intentionally unfolded (recorded 480px verdicts); no security/data-loss risk found in the Flow-owned overflow controller.
- Low findings 10/11 deferred with the rationale above; no High/Medium findings remain open.
- Mac/SHITBOX visual validation of screenshots is still pending (APPSERV Xvfb/Playwright harness validation done on this lane).
