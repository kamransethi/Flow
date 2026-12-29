# Tasks: ofk-canvas-guards-slash-inserts

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Capture Scope 1 2902 VSIX canvas entry/asset counts and clean-profile rendered-canvas evidence in `evidence/scope1-2902-canvas-check.md` + screenshot (FR-001, AC-001)
- [x] T002 Add `scripts/lib/ofkCanvasGuards.js`: require/dev build decision, stamp create/write/load, index local asset refs, dist/stamp/count verification, packaged-file check, fetch decision (FR-002, FR-003, FR-004, FR-007, AC-002, AC-003, AC-004, AC-007)
- [x] T003 Wire require mode and stamp into `scripts/build-ofk-canvas.js`, require/prod checks + dev warnings into `scripts/verify-build.js`, add `scripts/fetch-ofk-canvas-src.js` (FR-002, FR-003, FR-004, FR-005, AC-002, AC-003, AC-004, AC-005)
- [x] T004 Wire require mode into `package.json` release scripts, `scripts/run-release-gate.js`, `scripts/package.js`, `scripts/package-release.js` (`--prebuilt` too) and `scripts/release.mjs` (FR-005, AC-005)
- [x] T005 Make canvas Playwright/E2E/feature-tour tests fail instead of skip under `FLOW_REQUIRE_OFK_CANVAS=1`; include canvas specs in smoke (FR-006, AC-006)
- [x] T006 Add catalogue metadata for `ofk.canvas`, `d2.insert`, `dot.insert`, `drawio.insert`, drawing label/keywords and Mermaid keyword; regenerate command palette (FR-008, AC-008)
- [x] T007 Add shared `ofkCanvasFile.ts` helpers, typed messages/event wiring, `ofk.canvas` command, host handler with prompt/validation/collision/untitled rules, palette command collision parity, webview insert feature and D2/DOT/Draw.io starter fences (FR-008, FR-009, FR-010, FR-011, AC-008, AC-009, AC-010, AC-011)
- [x] T008 Add/extend guard, meta/search, handler, palette, webview insert and command tests (FR-007, FR-012, AC-002..AC-012)

## Phase 2: Verification

- [x] T009 Run focused Jest/typecheck/lints, then `flow-review` with retained `review.md`; fix High/Medium findings (FR-013, AC-013)
- [x] T010 Run require-mode full `npm run gate` including canvas tests actually running, plus explicit canvas Playwright/E2E runs; record evidence (FR-006, FR-013, AC-006, AC-013)
- [x] T011 Commit, push branch (checkpoint), write handoff; STOP for finish token — no develop merge/push, publish or version bump (FR-013, AC-013)
- [x] T012 Add explicit `onCustomEditor:<viewType>` activation events for all 12 custom editors, manifest test for every view type, and clean-profile branch-VSIX direct-open proof (`evidence/scope1-branch-direct-open.md`); update spec D2/out-of-scope (FR-014, AC-014)
