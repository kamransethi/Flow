# 2026-12-29 — Spec 249 toolbar overflow Wave 0+1 (APPSERV lane)

Implemented Wave 0+1 of spec 249 end to end on branch `spec-249-toolbar-overflow` (base `origin/develop` `42740e0`) in worktree `/srv/dev/workspaces/Flow/.opencode/worktrees/249-toolbar-overflow`: one shared measured-overflow contract now drives every Flow-rendered PanelShell header; no merge, push, publish, version bump or `.env` read was done. Pepper holds the serial finish token and runs flow-review + full gate on the merged tree.

## Commits

- `31434ab` docs(adr): adopt ADR 0042 and spec 249 toolbar overflow
- `872b78b` feat(ui): shared measured overflow controller and tiered planner (spec 249)
- `5be2f5f` feat(panels): convert Wave 1 headers to declared overflow items (spec 249)
- `734c22a` test(playwright): geometry matrix, vendor verdicts and refreshed acceptance evidence
- `f371473` docs(changelog): note measured panel header overflow and Office Fit cleanup
- final docs commit: this handoff + cost row + gate evidence in `specs/249-toolbar-overflow/evidence.md`

## What shipped

- ADR 0042 active (`docs/adr/0042-toolbar-overflow.md`) and shared planner extracted (`src/webview/shared/overflow/rankedModel.ts` + `tieredModel.ts`); ribbon imports the ranked model with unchanged behaviour.
- Shared controller (`src/webview/core/panelOverflow.ts`): inert probe natural/icon/compact widths, cached; `ResizeObserver` + rAF on the header row; 8px hysteresis; re-measure on font/theme/zoom/label changes; one `⋯` menu with folded items first grouped by heading and auxiliary entries after; focus preservation (`focused item folds -> ⋯`), Esc/ARIA parity, compact-hidden actions remain reachable in `⋯`.
- PanelShell React + DOM twins share declared items, controller and CSS; title shrink contract (`min-width: 0`, ellipsis, tooltip); shared `fileNameRestatesTitle` drops restating filenames and folds materially different ones as decorative; page input floor + atomic page/zoom units; Office duplicate Fit removed; PDF local wrap/filename breakpoint patch removed.
- Wave 1 surfaces converted: PDF, DOCX, PPTX, XLSX Flow header, HTML outline, graph header, diagram viewer, CLI-diagram viewer, BPMN/DMN/Form modeler headers, Excalidraw Flow header, OFK Flow header. Flow Sheets remains Wave 2 (architecture allowlist) and ribbon `»`→`⋯` remains Wave 3.
- Tests: pure planner/title tests (24 passed), architecture guard for declared items + banned surface header breakpoints, Playwright geometry matrix at 320/480/600/720/900/1024/1280 with long neutral titles (15 passed, smoke subset tagged `@smoke`), vendor verdicts at 480px (6 passed) and refreshed acceptance screenshots/evidence for all surfaces whose production files changed.
- Vendor verdicts recorded in `specs/249-toolbar-overflow/evidence.md`: IronCalc toolbar clips right controls at 480px with no fold; Excalidraw switches to compact mobile toolbar with no page overflow; bpmn-js/dmn-js/form-js palettes fit 480px (bpmn secondary align/arrange toolbar wraps 61px, recorded exception); OFK preview/canvas scales and picker fits.

## Local gate

`xvfb-run -a npm run gate` passed on clean `f371473`: build:debug 7.1s; lint:all 45.0s (all checks, acceptance 16/63); test 70.0s (886 suites, 9674 passed, 36 skipped, 3 todo); Playwright smoke 213.1s (208 passed, 1 skipped); E2E smoke 219.4s (13 passed); visual 21.3s (6 passed, 39 skipped). Gate stamped `f371473`; the final commit adds only docs/evidence/handoff, so Pepper's full gate on the merged tree is the final stamp.

## Next for Pepper

1. Review branch `spec-249-toolbar-overflow` (worktree clean; no merge/push done), run flow-review and full gate on the merged tree, then finish serially.
2. Residuals/exceptions: vendor bars are not folded by design; modeler secondary align/arrange toolbar wrap is the recorded header exception; Flow Sheets toolbar (Wave 2), graph floating bar/selection toolbar/Skills+Settings headers/status bar (Wave 2) and ribbon `»`→`⋯` merge (Wave 3) are out of scope per brief.
