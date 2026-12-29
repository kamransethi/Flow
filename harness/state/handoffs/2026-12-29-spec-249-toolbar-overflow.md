# 2026-12-29 — Spec 249 toolbar overflow Wave 0+1 (APPSERV lane)

Implemented Wave 0+1 of spec 249 end to end on branch `spec-249-toolbar-overflow` (base `origin/develop` `42740e0`) in worktree `/srv/dev/workspaces/Flow/.opencode/worktrees/249-toolbar-overflow`: one shared measured-overflow contract now drives every Flow-rendered PanelShell header; no merge, push, publish, version bump or `.env` read was done. Pepper holds the serial finish token and runs flow-review + full gate on the merged tree.

## Commits

- `31434ab` docs(adr): adopt ADR 0042 and spec 249 toolbar overflow
- `872b78b` feat(ui): shared measured overflow controller and tiered planner (spec 249)
- `5be2f5f` feat(panels): convert Wave 1 headers to declared overflow items (spec 249)
- `734c22a` test(playwright): geometry matrix, vendor verdicts and refreshed acceptance evidence
- `f371473` docs(changelog): note measured panel header overflow and Office Fit cleanup
- `a866135` fix(ui): compact essential overflow units before folding standard actions (spec 249 amendment)
- `465e55d` docs(spec-249): fold approved amendment, screenshots and RC rebuild note
- `63c8b51` fix(ui): address spec 249 flow-review findings
- `ae79b9c` docs(spec-249): record flow-review fixes, XLSX screenshots and refreshed acceptance
- final docs commit: gate result, review/cost/handoff closeout

## Kamran-approved amendment (2026-12-29)

- Planner ladder is now labels → fold `decorative`/`secondary` → compact `essential` units → fold `standard` → fold `essential` last resort at the floor (~320px); commit actions and `⋯` never fold/clip. Planner comments, ADR 0042, spec and unit tests updated (tests prove compact-essential precedes fold-standard, essential-fold is last, and decorative filename drops before controls).
- Explicit non-duplicate filename step documented and tested: a restating filename is dropped; a materially different filename truncates (bounded 24ch ellipsis) and drops before any control folds, tooltip/status retaining full text. Screenshots were checked visually: title truncates with tooltip, page unit stays readable, Present remains visible, and right-side utility controls are reachable in the overflow menu (≤2 clicks).
- Remaining Wave 2 and Wave 3 are explicitly listed in `specs/249-toolbar-overflow/spec.md` (graph floating bar + legend, selection toolbar, Flow Sheets toolbar, Skills/Settings header + rail, status bar prioritise/fold; ribbon `»`→`⋯` merge, floor degradation, focus preservation, exact width, zoom/UI-scale re-measure).
- Evidence screenshots: 12 long-path PDF/DOCX/PPTX PNGs at 320/480/720/1280 under `specs/249-toolbar-overflow/evidence/screenshots/` (geometry-asserted first, then captured; all 12 visually inspected).
- RC rebuild implication recorded: webview bundles changed, so RC `2026.12.2902` is superseded and a new RC VSIX must be rebuilt at the landed HEAD + clean-profile smoke before any launch decision. Launch held; nothing published.
- Review-fix verification: focused Jest 6 suites / 63 tests passed; geometry matrix 18 passed; vendor 6 passed; `@screenshots` 1 passed (16 PNGs); `cli-diagram-panel.spec.ts` 4 passed; `lint:all` passed all 22 checks.
- Flow-review full `xvfb-run -a npm run gate` passed on clean `ae79b9c` after queue wait (stamped): build:debug 6.6s; lint:all 34.4s (all 22 checks); test 55.3s (886 suites, 9682 passed, 36 skipped, 3 todo); Playwright smoke 171.8s (208 passed, 1 skipped); E2E smoke 204.7s (13 passed); visual 19.8s (6 passed, 39 skipped). First attempt timed out after ~10 min waiting behind another lane; rerun completed.

## What shipped

- ADR 0042 active (`docs/adr/0042-toolbar-overflow.md`) and shared planner extracted (`src/webview/shared/overflow/rankedModel.ts` + `tieredModel.ts`); ribbon imports the ranked model with unchanged behaviour.
- Shared controller (`src/webview/core/panelOverflow.ts`): inert probe natural/icon/compact widths, cached; `ResizeObserver` + rAF on the header row; 8px hysteresis; re-measure on font/theme/zoom/label changes; one `⋯` menu with folded items first grouped by heading and auxiliary entries after; focus preservation (`focused item folds -> ⋯`), Esc/ARIA parity, compact-hidden actions remain reachable in `⋯`.
- PanelShell React + DOM twins share declared items, controller and CSS; title shrink contract (`min-width: 0`, ellipsis, tooltip); shared `fileNameRestatesTitle` drops restating filenames and folds materially different ones as decorative; page input floor + atomic page/zoom units; Office duplicate Fit removed; PDF local wrap/filename breakpoint patch removed.
- Wave 1 surfaces converted: PDF, DOCX, PPTX, XLSX Flow header, HTML outline, graph header, diagram viewer, CLI-diagram viewer, BPMN/DMN/Form modeler headers, Excalidraw Flow header, OFK Flow header. Flow Sheets remains Wave 2 (architecture allowlist) and ribbon `»`→`⋯` remains Wave 3.
- Tests: focused planner/title/DOM/architecture tests (41 passed after amendment), architecture guard for declared items + banned surface header breakpoints, Playwright geometry matrix at 320/480/600/720/900/1024/1280 with long neutral titles (15 passed, smoke subset tagged `@smoke`), vendor verdicts at 480px (6 passed) and refreshed acceptance screenshots/evidence for all surfaces whose production files changed.
- Vendor verdicts recorded in `specs/249-toolbar-overflow/evidence.md`: IronCalc toolbar clips right controls at 480px with no fold; Excalidraw switches to compact mobile toolbar with no page overflow; bpmn-js/dmn-js/form-js palettes fit 480px (bpmn secondary align/arrange toolbar wraps 61px, recorded exception); OFK preview/canvas scales and picker fits.

## Flow-review fixes (commit `63c8b51`)

Fresh reviewer `ses_d3d341c30ffe7GH6jk4X5IDSTM` reviewed `origin/develop...465e55d`: no Critical; 3 High + 5 Medium fixed with tests (see `specs/249-toolbar-overflow/review.md`): (1) hide empty item slots after folding and model/check no empty slots + 300px threshold; (2) move shared compact-input width to `@layer features` so HTML/graph compact widths (92px/120px) win, with a Playwright compact-width test; (3) trigger visibility counts only menu-capable actions, file-only headers hide it and a visible trigger always opens a non-empty menu; (4) essential inputs (page/search/filter) are `neverFold` and stay focusable at 240px; (5) CLI toggle preserves `.ui-button-label`; (6) restored Diagram viewer `Fit to window` and refreshed 215 acceptance; (7) full gate rerun on findings-fixed tree; (8) geometry reachability/empty-slot/narrow tests strengthened. Low 9/12 fixed, Low 10/11 deferred with rationale in `review.md`. XLSX long-title screenshots at 320/480/720/1280 added under `specs/249-toolbar-overflow/evidence/screenshots/` (16 PNGs total; APPSERV Xvfb/Playwright harness validated; Mac/SHITBOX visual later).

## Local gate

Pre-amendment `xvfb-run -a npm run gate` passed on clean `f371473`: build:debug 7.1s; lint:all 45.0s (all checks, acceptance 16/63); test 70.0s (886 suites, 9674 passed, 36 skipped, 3 todo); Playwright smoke 213.1s (208 passed, 1 skipped); E2E smoke 219.4s (13 passed); visual 21.3s (6 passed, 39 skipped). After flow-review fixes, full `xvfb-run -a npm run gate` passed on clean `ae79b9c`: build:debug 6.6s; lint:all 34.4s; test 55.3s (886 suites, 9682 passed, 36 skipped, 3 todo); Playwright smoke 171.8s (208 passed, 1 skipped); E2E smoke 204.7s (13 passed); visual 19.8s (6 passed, 39 skipped). Gate stamped `ae79b9c`; the final docs commit adds only review/evidence/handoff closeout, so Pepper's full gate on the merged tree is the final stamp.

## Next for Pepper

1. Review branch `spec-249-toolbar-overflow` (worktree clean; no merge/push done), run flow-review and full gate on the merged tree, then finish serially.
2. Residuals/exceptions: vendor bars are not folded by design; modeler secondary align/arrange toolbar wrap is the recorded header exception; Flow Sheets toolbar (Wave 2), graph floating bar/selection toolbar/Skills+Settings headers/status bar (Wave 2) and ribbon `»`→`⋯` merge (Wave 3) are out of scope per brief.
