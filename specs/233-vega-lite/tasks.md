# Tasks: vega-lite

**Input**: [spec.md](spec.md), [plan.md](plan.md), [spike-report.md](spike-report.md)
**Status**: Draft — awaiting Kamran plan approval; D1–D4 answers required before their slices.

## Phase 1: Shared policy, host twin and data resolver

- [ ] T001 Confirm D1–D4 answers with the owner and record them in spec.md; adjust this task list/plan if any recommendation is overruled (FR-001, FR-003, FR-007)
- [ ] T002 Add the pure shared Vega-Lite policy module: JSON/JSONC parse per D2 with line/col, `usermeta.embedOptions` + `config` loader/expression strip, `data.url` pre-scan rejection, expression/href/image rules, spec 512 KB cap, error taxonomy and shared loader/interpreter wiring (FR-003, AC-003)
- [ ] T003 Add policy unit tests for JSONC/strict, all malicious fixtures, caps, `Function`-throw proxy and error messages (FR-003, AC-003)
- [ ] T004 Add the Node side-bundle twin entry/adapter (compile + ast parse + view; no DOM/canvas; alias `vega-canvas` to browser build; static SVG with injected `description` aria-label sanitized) and `build-side-bundles.js` entry (FR-002, FR-008, AC-002, AC-010)
- [ ] T005 Add host data resolver + watcher: workspace-relative CSV/TSV/JSON/GeoJSON, typed rows, 5 MB/50k caps, named rejections (remote/protocol-relative/file/data/absolute/parent escape/symlink escape/unsupported), `data.values` injection, data-file save re-render message wiring (FR-007, AC-009)
- [ ] T006 Add Jest tests for resolver caps/rejections/watcher payloads and Node-20-target host twin SVG/no-DOM/no-canvas/PNG limitation (FR-007, FR-008, AC-009, AC-010)

## Phase 2: Registry, build, budgets and pins

- [ ] T007 Add `vega-lite` registry row to `src/shared/diagramFormats.json` and extend `scripts/generate-diagram-registry.js` for aliases per D1, side-bundle fence validation and the `.vl.json` `flow.vegaLite` custom editor contribution; regenerate registry + package.json and add generator tests (FR-001, AC-001)
- [ ] T008 Add exact pinned dependencies (`vega-lite` 6.5.0, `vega` 6.4.5, `vega-interpreter` 2.3.6, `vega-tooltip` 2.0.1), minor caps in `scripts/update-dependencies.js`, and BSD-3-Clause ×4 entries in `THIRD_PARTY_LICENSES.md` (FR-002, AC-002, AC-013)
- [ ] T009 Add the lazy webview engine chunk entry to `scripts/build-webview.js` (dynamic import, not in main/sheet bundles), budgets in `scripts/lib/bundleBudgets.js` and presence/symbol checks in `scripts/verify-build.js`; prove release sizes within budgets (FR-002, AC-002)

## Phase 3: Webview card, editor, linked preview, viewer and insert

- [ ] T010 Build the webview engine glue: dynamic import cache, policy + interpreter + deny-all loader, tooltip 2.0.1 shared id/escaping, Flow theme config from tokens per D3 (default mark colour mapped), shared error state + watchdog (FR-003, FR-004, AC-003, AC-004)
- [ ] T011 Implement the registry-driven `vegaLite` fence node/card with canonical + D1 alias fences, shared Flow chrome, split source editor Apply/Cancel, byte-preserved save, in-card errors, canvas fallback >5k marks with note, Copy/Save SVG/Save PNG actions and finalize/dispose cleanup (FR-004, AC-004, AC-005)
- [ ] T012 Add resize (container width + debounced bursts), theme switch (light/dark/high-contrast), tooltip/brush/zoom/bound inputs, `description` aria-label + missing-description hint, focusable chart container and host-confirm https href handling (FR-004, FR-012, AC-005, AC-006)
- [ ] T013 Add the preview-first `.vl.json` custom editor (`flow.vegaLite`) with source pane + live chart, dirty/save/revert/external-change/hot-exit, JSONC per D2, named errors with source visible and strict `webviewShell` CSP; register in `src/features/activation/editors.ts` (FR-005, AC-007)
- [ ] T014 Add linked `![]()` content renderer + embed card for `.vl.json` and extend the diagram viewer with interactive chart + source Apply pane + zoom/fit (FR-006, AC-008)
- [ ] T015 Add the "Insert Vega-Lite chart" command/slash entry with three described inline-data templates (bar, line over time, scatter) and tests (FR-010, AC-012)
- [ ] T016 Add Playwright/E2E tests for fence aliases, save fidelity, split editor/apply, linked preview, viewer, `.vl.json` editor lifecycle and insert templates (FR-004, FR-005, FR-006, FR-010, AC-005, AC-007, AC-008, AC-012)
- [ ] T017 Add the airgap Playwright test under `webviewShell` CSP with throwing `Function`, zero outside requests/violations, bar/line/scatter render, malicious fixtures neutralised, tooltip/brush/resize/theme/finalize leak and 10k/mark-threshold timing assertions (FR-003, FR-004, AC-004, AC-005, AC-006)

## Phase 4: Export, agent tools and docs

- [ ] T018 Wire host twin static SVG into Word/PDF/HTML export (`src/features/diagramRenderer.ts` / `documentExport.ts`) with sanitization + description label injection; keep PNG export in the webview canvas (FR-008, AC-010)
- [ ] T019 Add `vega-lite` to `flow_validate_diagram`, `flow_get_diagram` and `flow_get_diagram_syntax` via the shared policy + host twin; update `src/shared/toolCatalog.ts`, regenerate `package.json` with `npm run generate:lm-tools` and add parity tests against renderer verdicts (FR-009, AC-011)
- [ ] T020 Update `docs/site/03.diagrams/01.diagrams.md`, the feature-tour sample/docs and `src/features/featureTour.ts`; add the new ADR via `npm run adr:new`, regenerate ADR catalog, update `CHANGELOG.md` `[Unreleased]` (FR-010, FR-011, AC-012, AC-013)
- [ ] T021 Update `webviewSurfaceChrome.test.ts` classification for any new webview entry, verify Flow theme/status bar/chrome bridge and light/dark/high-contrast screenshots with acceptance rows (FR-012, AC-006, AC-014)

## Phase 5: Verification

- [ ] T022 Run all focused Jest/Playwright/E2E/doc checks mapped to AC-001–AC-014, fix failures, and run bounded `flow-review` for shared policy/security/registry/architecture changes (FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007, FR-008, FR-009, FR-010, FR-011, FR-012, AC-001, AC-002, AC-003, AC-004, AC-005, AC-006, AC-007, AC-008, AC-009, AC-010, AC-011, AC-012, AC-013, AC-014)
- [ ] T023 Run full `npm run gate` green, record verification/evidence under this spec, check tasks/checklist, and finish through the normal feature workflow without publishing or M8ven work (FR-002, FR-012, AC-002, AC-004, AC-006, AC-013, AC-014)
