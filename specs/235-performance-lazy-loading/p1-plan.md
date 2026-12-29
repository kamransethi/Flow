# Spec 235 Phase 2 (P1) plan note — 2026-12-29

**Status**: Reference plan only. No P1 implementation in Lane B (release hardening); T013, T014 and T015 remain open in `tasks.md`. This note records the safe order, risks and gates for the next P1 session.

**Measured baseline (2026-12-29 release build on branch `lane-b-sheets-rc-hardening` after integrating `origin/develop` `fa4bac0`)**:
`dist/extension.js` 3,031,313 B, `dist/webview.js` 4,612,621 B, eager JS (`extension.js` + `webview.js`) **7,643,934 B** against the P0 ratchet 7,700,000 B and the P1 hard gate 6,000,000 B (pre-merge `5c697c8` baseline was 7,643,387 B). T016's infrastructure is already in place from P0/spec 239: `EAGER_JS_BUDGET` and `EAGER_JS_P1_HARD_BUDGET` in `scripts/lib/bundleBudgets.js`, the eager-JS sum gate in `scripts/verify-build.js`, and pass/fail plus failure-output coverage in `src/__tests__/architecture/bundleBudgets.test.ts`.

## Safe order

1. **T016 remainder — switch the hard gate only after measurements clear it.** Keep the 7,700,000 B ratchet during work; once T015 and T013 push the measured eager total under 6,000,000 B with headroom, set `EAGER_JS_BUDGET` to the 6,000,000 B P1 hard gate (or make the hard gate active), update the budget comments/tests and record the measured value in evidence. Do not lower the gate speculatively before the bundles shrink.
2. **T015 — webview lazy features first.** Start with the largest eager contributors in `src/webview/features/index.ts` (`@ironcalc/workbook` spreadsheet embed, `@bpmn-io/form-js` viewer/editor, settings overlay/React, emoji picker, presentation/AI/table features), replacing static side-effect imports with lazy loaders/host-injected bundles using the proven side-bundle pattern. Trim `lowlight` common grammars. This is isolated to the webview bundle, gives the biggest reduction with no host command/tool contract changes, and produces the headroom needed for the host split. Add per-chunk budgets and presence checks as each chunk moves.
3. **T013 — extension host side bundles next.** Extract host-heavy features behind thin eager registrations, largest first: DOCX/HTML export stack (`@turbodocx/html-to-docx` ~1.28 MB), diagram/resvg renderers, LLM providers, feature tour, doctor, CLI install. Commands, LM tools and custom-editor registrations must stay eager and behave identically; load side bundles on first use with progress/error feedback through `startLongRunningOperation`. Add side-bundle budgets in `scripts/lib/bundleBudgets.js` and presence checks in `scripts/verify-build.js`. Target eager `extension.js` <= 1.2 MB.
4. **T014 — deferred knowledge-graph/wikilink indexing last.** Make activation register providers/commands and return, schedule the initial index on idle after the first editor is ready, reuse the incremental cache, cap concurrency, yield to typing, and keep an explicit full-reindex command. Do this after bundle shape is stable so measurements isolate indexing behaviour. Coordinate with graph, wikilink, backlink and LM-tool consumers so the first editor and `flow_*` tools never read a missing index.
5. **T017/T018 — verification and close-out.** Add the Jest/Playwright/E2E coverage listed in `tasks.md` (side-bundle loading/progress/errors, deferred indexing, lazy webview features/CSP, eager budget gate), run the Phase 0 1k/10k measurement harness for activation/index/typing/memory, record evidence under this spec, run `flow-review` for the host/shared/build changes, then `npm run gate`. No publish or release.

## Risks and mitigations

- **IIFE dynamic imports cannot split**: `scripts/build-webview.js` emits one IIFE bundle; host-injected lazy bundles or ESM splitting are the fallback (Option B in `spec.md`). Prototype one feature (emoji picker) end to end before moving the rest.
- **CSP and nonce handling**: lazy scripts must keep the strict CSP (`default-src 'none'`, nonce scripts, no connect, no unsafe-eval). Reuse the Mermaid on-demand loader/relay pattern and add a zero-CSP-violation Playwright test per lazy feature.
- **Thin host registrations break silently**: commands, LM tools, custom editors, status items and activation events must stay registered in `extension.js`; add presence/symbol checks and first-use error tests so a missing side bundle fails with feedback, not a dead command.
- **Deferred indexing regressions**: wikilinks, backlinks, graph and LM tools can query before the idle index runs. Keep a cheap synchronous-or-cached path for open-note features, expose indexing status, and prove first-editor typing latency and LM tool answers in tests.
- **Budget shrink-only**: per-bundle budgets and the eager gate must fail on any increase; new chunks need explicit budgets in the same change. Do not raise the 6,000,000 B hard gate.
- **Measurement noise**: single-run numbers vary; record 1k/10k activation, index time/CPU, event-loop lag, typing latency and memory with the Phase 0 method and note machine conditions.

## Gates per step

- Focused Jest: bundle-budget/presence tests, lazy-loader/registration tests, indexing/activation tests, editor view-state tests.
- Playwright: lazy-feature load and failure/CSP tests, Flow Sheets/spreadsheet/form panels still render after their bundles move, Mermaid on-demand and cache-token tests remain green.
- Real VS Code E2E: 1k/10k vault measurements, first-open/typing latency, panel/provider retain policy, lazy feature first-use.
- Release build: `npm run build:release:no-test` + `npm run verify-build` with eager JS and every bundle budget; record sheet-panel and new chunk sizes.
- `flow-review` before the gate for build, shared and host changes; full `npm run gate` before close-out. No publish.
