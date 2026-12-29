# Tasks: performance-lazy-loading

**Input**: [spec.md](spec.md), [plan.md](plan.md), [spike-report.md](spike-report.md)
**Status**: In progress - G1-G4 approved 2026-12-28 17:38 EST (G2 change: persist undo/redo history before Markdown retain-off); Phase 1 P0 implemented, reviewed and gate-passed; Phase 2-3 pending.

## Phase 0: Spike evidence (done)

- [x] T001 Confirm spec number 235 provisional (234 reserved for D2 hybrid), scaffold spec 235 files and stop at plan approval; record G1-G4 recommendations (FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007, FR-008, AC-001, AC-002, AC-003, AC-004, AC-005, AC-006, AC-007, AC-008)
- [x] T002 Run esbuild metafile audit of release webview.js and extension.js, rank contributors/barrels, and record measured eager-JS baseline vs <=6 MB proposal (FR-004, FR-006, FR-007, AC-004, AC-006, AC-007)
- [x] T003 Prototype Mermaid on-demand injection under strict CSP with nonce reuse and measure plain-tab JS 10.11 MB -> 4.61 MB, relay path, and Date.now() vs build-versioned cache-bust behavior (FR-001, FR-002, AC-001, AC-002)
- [x] T004 Prove Markdown retain-off state via real VS Code hide/show: content/dirty/scroll/selection/undo with retain ON, retain OFF baseline and scroll/selection prototype; classify all other editors/panels by unsaved transient state (FR-003, AC-003)
- [x] T005 Measure cold activation, first-open to editable (plain/mermaid/OFK), 1k/10k indexing time/CPU/event-loop lag, typing latency during index and tab heap x1/x5/x10 retain ON/OFF (FR-003, FR-005, AC-003, AC-005)
- [x] T006 Write spike-report.md and evidence JSON/harness under specs/235-performance-lazy-loading/; preserve local commits, specs 232/233 and constraints; report residuals (FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007, FR-008, AC-001, AC-002, AC-003, AC-004, AC-005, AC-006, AC-007, AC-008)

## Phase 1: P0 implementation (after plan approval)

- [x] T007 Record owner answers to G1-G4 and adjust scope/ACs before coding: Kamran approved 2026-12-28 17:38 EST with G2 change to persist undo history before retain-off; G4 P0 ratchet <=7.7 MB toward 6,000,000 B P1 (FR-001, FR-002, FR-003, FR-007, AC-001, AC-002, AC-003, AC-007)
- [x] T008 Implement lazy Mermaid loading (remove unconditional tag; fence/linked .mmd host detection + webview relay with reused nonce; lazy mermaid.ts init; skeleton/error/retry; linked/viewer paths) (FR-001, AC-001)
- [x] T009 Add build-versioned asset token helper and use it for webview.js/css instead of Date.now(); unit tests + Playwright cache-reuse proof (FR-002, AC-002)
- [x] T010 Implement Markdown state restore (scroll/selection via webview state API readiness-guarded; TextDocument content/dirty) and G2 undo/redo history persistence; drop retain for Markdown and read-mostly panels/editors; keep retain for unsaved-transient surfaces; real VS Code hide/show tests (FR-003, AC-003)
- [x] T011 Write Playwright/E2E/Jest tests for Mermaid lazy + CSP relay, cache token/reuse, retain policy/state restore/undo/redo and provider options; run focused checks (FR-001, FR-002, FR-003, AC-001, AC-002, AC-003)
- [x] T012 Run `npm run gate`, `flow-review` for shared/host/build changes, record cost/evidence; no publish (FR-001, FR-002, FR-003, AC-001, AC-002, AC-003)

## Phase 2: P1 implementation

- [ ] T013 Split extension host heavy features (DOCX/HTML export stack, diagram/resvg renderers, LLM providers, feature tour, doctor, CLI install) into CJS side bundles with thin registrations and first-use progress; add side-bundle budgets/presence checks; reach eager extension <=1.2 MB (FR-004, AC-004)
- [ ] T014 Defer knowledge-graph and wikilink indexing: activation register-and-return, idle start after first editor ready, incremental cache, concurrency cap/yield, full reindex command; record 1k/10k activation/index/typing memory measurements and budgets (FR-005, AC-005)
- [ ] T015 Remove webview features barrel side-effect imports and add lazy loaders/host-injected bundles for emoji-picker, IronCalc embed, form-js, settings/React, presentation/AI/tables; trim lowlight; verify metafile reduction and chunk budgets (FR-006, AC-006)
- [x] T016 Implement `EAGER_JS_BUDGET` in bundleBudgets + verify-build eager sum gate with staging per G4; add unit tests for pass/fail/failure output and update per-bundle budgets/comments (FR-007, AC-007) — landed in P0 (spec 239); P1 remaining action is activating the 6,000,000 B hard gate after T013/T015
- [ ] T017 Add Jest/Playwright/E2E tests for side-bundle loading/progress/errors, deferred indexing, lazy webview features/CSP, eager budget gate; run benchmarks (FR-004, FR-005, FR-006, FR-007, AC-004, AC-005, AC-006, AC-007)
- [ ] T018 Run `npm run gate`, `flow-review`, record measurements/evidence; no publish (FR-004, FR-005, FR-006, FR-007, AC-004, AC-005, AC-006, AC-007)

## Phase 3: P2 after P0/P1 measurements

- [ ] T019 Prune/dedupe VSIX (OFK icon data, shared React chunk, single Mermaid engine, pdfjs cmap/font review), add/preserve budgets for sheet-panel and every new chunk, measure VSIX/install deltas (FR-008, AC-008)
- [ ] T020 Evaluate and implement Graphviz WASM as a lazy host-side engine with shared worker/cache/error patterns; measure size/latency (FR-008, AC-008)
- [ ] T021 Decide D2 engine per G3 (bundled vs download pack vs CLI-only), record ADR with evidence, implement only after decision (FR-008, AC-008)
- [ ] T022 Update docs/changelog/ADR catalog, add tests for VSIX prune/budgets/Graphviz/D2 decision, run `npm run gate` and `flow-review` (FR-008, AC-008)
