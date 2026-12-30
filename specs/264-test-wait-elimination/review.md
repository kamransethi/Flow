# Review — Spec 264 test wait elimination

## Scope

- Branch `test-wait-elimination`, base `32d7fcf`, reviewed working-tree diff before commit.
- Changed scope: test files under `src/__tests__/e2e` and `src/__tests__/playwright`, new `src/__tests__/playwright/playwrightWait.ts`, `harness/checks/lint-test-waits.js`, `harness/config/test-wait-allowlist.json`, `harness/tests/testWaitGuard.test.ts`, `harness/docs/TESTING.md`, `harness/docs/WORKFLOW.md`, `package.json`, and `specs/264-test-wait-elimination/*`.
- One bounded fresh reviewer subagent (session `ses_d382700e0ffezahTehuoBBzt52`) inspected the diff; files inspected: `src/__tests__/e2e/helpers/launch.ts`, `src/__tests__/e2e/41-performance-p0.spec.ts`, `src/__tests__/e2e/40-feature-tour.spec.ts`, `src/__tests__/e2e/openflow-canvas.spec.ts`, `src/__tests__/e2e/30-typing-and-sync.spec.ts`, `src/__tests__/e2e/33-agent-edit-review.spec.ts`, changed Playwright specs and `playwrightWait.ts`, the guard/allowlist/test, `harness/docs/TESTING.md`, `harness/docs/WORKFLOW.md`, `package.json`, and `specs/264-test-wait-elimination/*`. No production code was touched.

## Findings and resolutions

| Severity | Finding | Resolution |
| --- | --- | --- |
| high | `src/__tests__/e2e/openflow-canvas.spec.ts:262` asserted a pre-poll layout snapshot, so the resize test stayed contradictory/flaky. | Fixed: the poll now waits for the fit condition, then the snapshot is read after the poll and asserted. |
| high | `specs/264-test-wait-elimination/results.md` still had unresolved result placeholders. | Fixed: focused Playwright result (321 passed, 1 skipped, 228 s) and gate level table (including the `test` failure and directly run smoke levels) filled in. |
| medium | `src/__tests__/e2e/41-performance-p0.spec.ts:356` dispatched a synthetic blur before hiding, masking the natural hide/flush path. | Fixed: synthetic blur removed; the test waits for the selection-scroll pass and exact scroll position, then lets tab hide flush naturally. Re-ran the test twice green. |
| medium | Onboarding dismissal loops in `launch.ts`/`40-feature-tour.spec.ts` check visibility immediately; a late-mounting modal could be missed. | Mitigated: `settleWindow` dismisses after webview attach and again after editor readiness; focused E2E runs and the gate E2E smoke pass. Residual low risk if VS Code introduces a delayed modal later. |
| medium | `30-typing-and-sync` and `33-agent-edit-review` removed the pre-external-write settle without a replacement readiness signal. | Accepted with focused test evidence: both specs passed after removal (30: 7 tests; 33: 3 tests); external write triggers the host watcher flow directly. Re-check if either flakes. |
| medium | `TESTING.md` and `WORKFLOW.md` `lint:all` lists omitted the new guard. | Fixed: `lint:test-waits` added to both docs. |
| low | Generic allowlist reasons retain real sleeps in a few unit tests; count-only keys can hide added call sites in a file. | Accepted: reasons are file-specific and the guard fails on any count increase; helper-sleep sites are covered by allowing their setTimeout definition. |
| low | Guard tests did not cover non-zero `setTimeout`, `Atomics.wait`, or overflow counts. | Fixed: guard tests now cover both wait kinds and allowlist-count overflow; 6 passed. |
| low | Results/inventory claimed 95 allowlist keys while the JSON has 90 key counts plus 5 helper-sleep call sites. | Fixed: wording now states 90 guard keys + 5 helper-sleep call sites. |

## Tests run

- `npx jest harness/tests/testWaitGuard.test.ts` — 6 passed.
- Focused Playwright changed specs — 321 passed, 1 skipped (228 s).
- Focused E2E changed specs — passed except four pre-existing `develop` failures (confirmed by running the same specs on unmodified `develop`): `23-mermaid-convert-to-drawing`, `29-pdf-viewer` link tests (flaky race), `36-flow-home` badge, `42-get-started-walkthrough` stale copy.
- `41-performance-p0.spec.ts` — green twice after removing the synthetic blur (3 tests full file in 29.8 s).
- Full gate (`npm run gate`) — blocked at `test` on pre-existing `develop` failures (`gitRestoreService.realgit`, `gitRecovery.realgit`; `cli.test` load timeout, focused retry passes); `build:debug` and `lint:all` passed; `test:playwright:smoke` (224 passed, 2 skipped) and `test:e2e:smoke` (16 passed) passed when run directly.

## Residual risk

- The remaining E2E failures match `develop`'s pre-existing failures listed above; they are not caused by wait removal and assertions were not weakened.
- `30-typing-and-sync` and `33-agent-edit-review` no longer wait before an external write; if startup-speed variance appears on slower machines, add an observable readiness signal rather than a sleep.

## Integration note

Fresh `origin/develop` (`971213a`) merged cleanly on 2026-12-30 and the spec
folder was renumbered from provisional 002 to 264. The merged tree adds
`lint:test-waits` allowlist entries for 9 fixed waits that landed in specs 259
and 262; existing test assertions and timeouts were unchanged. The earlier
`realgit` failures passed with `GIT_CONFIG_NOSYSTEM=1`; the `cli.test.ts`
timeout reproduced once under cold load and passed on focused retry.
