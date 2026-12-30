# Spec 264 — Test wait elimination results

Phase 2 baseline and post-change measurements, focused suites, and gate results.
Full wait-by-wait classifications are in [inventory.md](inventory.md).

## Change summary

- Inventory: 204 fixed-wait rows in 85 files (`waitForTimeout` 152, non-zero `setTimeout` 42, `Atomics.wait` 5, helper-sleep calls 5).
- Removed: 109 fixed waits (107 `waitForTimeout`, 2 `setTimeout`), 60,230 ms of declared fixed wait time.
  - 90 replaced with condition/event waits (`expect.poll`, `waitForFunction`, `pollFrame`, render-settle frames, DOM/state probes).
  - 19 deleted as redundant with existing auto-waiting assertions or unnecessary preparation.
- Kept and allowlisted with owner + reason: 95 residual rows across 51 files in `harness/config/test-wait-allowlist.json` (90 explicit guard key counts plus 5 helper-sleep call sites covered by the allowlisted helper definition).
- Added guard: `npm run lint:test-waits` (`harness/checks/lint-test-waits.js`), wired into `lint:all`. It fails on any new unallowlisted `waitForTimeout`, non-zero `setTimeout` sleep or `Atomics.wait`; allowlist entries require `owner`, `reason` and exact counts.
- Test for the guard: `harness/tests/testWaitGuard.test.ts` (6 passed).

## E2E focused wall times (Windows, VS Code Development Host)

Measured with `npx playwright test --config playwright.e2e.config.ts <spec>` per file, same machine, before edits vs after edits. `29-pdf-viewer` is excluded from the comparison because both its second-link test and, on repeated runs, its first-link test fail on unmodified `develop` too (PDF viewer page-2/page-3 race, pre-existing).

| Spec | Before (ms) | After (ms) | Change | Notes |
| --- | ---: | ---: | ---: | --- |
| 38-office-viewer | 28,793 | 25,778 | -10.5% | Office E2E; all 3 passed |
| 33-agent-edit-review | 35,252 | 25,590 | -27.4% | 2,500 ms preparation wait removed |
| 30-typing-and-sync | 67,059 | 53,654 | -20.0% | all 7 passed |
| 31-save-fidelity | 31,309 | 29,897 | -4.5% | all 3 passed |
| 37-large-repo-open | 25,014 | 19,165 | -23.4% | 10,000 ms wait replaced by graph.json poll |
| 41-performance-p0 | 49,611 | 30,956 | -37.6% | final green run; 3 passed |
| 40-feature-tour | 95,178 | 72,933 | -23.4% | all 3 passed |
| 29-pdf-viewer | 56,724 | — | — | pre-existing failure/flake on `develop` (see residuals) |

Focused changed E2E specs also run after edits (wall ms shown; failures match the same tests on unmodified `develop`):

`17-knowledge-graph` 9,503 pass; `23-mermaid-convert-to-drawing` 9,954 (pre-existing failure confirmed on `develop`); `12-spreadsheet` 24,050 pass; `35-html-outline` 18,936 pass; `36-flow-home` 14,666 (pre-existing failure confirmed on `develop`); `ofk-file-editor` 9,892 pass; `dmn` 9,429 pass; `form` 8,994 pass; `05-search-replace` 8,836 pass; `openflow-canvas` 33,707 pass; `22-selection-toolbar` 16,664 pass; `28-linked-file-health` 9,865 pass; `42-get-started-walkthrough` 9,140 (pre-existing failure confirmed on `develop`).

## Playwright focused suite

- Changed Playwright specs: 21 files. Declared fixed waits in those files: 67 waits / 20,630 ms before -> 3 waits / 600 ms after (the 3 are the skipped acceptance-screenshot-only waits in `graph-bloom-layout.spec.ts`). Removed 64 waits / 20,030 ms.
- Focused changed-spec run: `npx playwright test <21 changed specs>`.

- Final green run: 321 passed, 1 skipped, 228,063 ms (`3.8m`) wall time. A before wall time for the 21-spec focused bundle was not separately captured; its declared fixed-wait total fell from 20,630 ms to 600 ms as above.

Pre-existing failures confirmed on unmodified `develop` (not caused by wait changes, assertions preserved):
`23-mermaid-convert-to-drawing`, `29-pdf-viewer` second-link (and flaky first-link), `36-flow-home` badge, `42-get-started-walkthrough` stale expected text (`Workspace health → Open full graph` vs current `Open full graph` / collapsed `Workspace health` copy).

## Gate

Full gate (`npm run gate`) on this branch HEAD on Windows, 2026-12-30:

| Level | Result | Wall time |
| --- | --- | ---: |
| `build:debug` | passed | 32.0 s |
| `lint:all` (includes `lint:test-waits`) | passed | 31.8 s |
| `test` | **failed** — 4 failed, 9858 passed, 40 skipped, 3 todo in 118.2 s | 118.2 s |
| `test:playwright:smoke` | passed when run directly after the gate stopped: 224 passed, 2 skipped | 182.4 s |
| `test:e2e:smoke` | passed when run directly after the gate stopped: 16 passed | 189.6 s |

Gate blocked at `test` on pre-existing failures unrelated to this branch (no production files changed): `gitRestoreService.realgit.test.ts` (2 tests) and `gitRecovery.realgit.test.ts` (1 test) reproduce on the unmodified main `develop` checkout; `cli.test.ts` timed out under full-suite load and passes on focused retry. The gate did not stamp HEAD because the `test` level failed. Branch committed and pushed; no merge to `develop` and no publish (launch held).

## Merged-tree integration (2026-12-30, APPSERV Linux)

- Integrated fresh `origin/develop` (`971213a`, including `263-merge-queue`) into `test-wait-elimination`; merge was clean.
- Renumbered the provisional spec folder from `002` to `264-test-wait-elimination` (next free number after `origin/develop` reached 263) and updated tracked references.
- `lint:test-waits` flagged 9 fixed waits that landed on `origin/develop` in specs 259 and 262 (3 files): allowlisted them with owner and reason without changing their tests. Merged allowlist: 104 residual rows across 54 files (99 guard keys + 5 helper-sleep call sites).

Known failures verified on the merged tree with `GIT_CONFIG_NOSYSTEM=1`:

| Check | Result | Notes |
| --- | --- | --- |
| `gitRestoreService.realgit.test.ts` + `gitRecovery.realgit.test.ts` (`--runInBand`) | passed | 2 suites, 17 tests passed on the merged tree and on unmodified `origin/develop` (`971213a`); the earlier failures were the parent-env `GIT_CONFIG_NOSYSTEM` issue, not the branch. |
| Combined realgit + `cli.test.ts` (`--runInBand`) | realgit passed; `cli.test.ts` 1 timeout | `ports validate-markdown, validate-diagram, get-diagram, search-icons and diagram-syntax` exceeded Jest's 10 s timeout once under cold/parallel load; focused retry passed in 1.36 s. The branch changes no `cli` spec or production file, so this is the pre-existing load flake; the test timeout was not raised and no assertion was weakened. |
| `npm run lint:all` | passed | Includes `lint:test-waits`; `lint:specs` OK (82 specs). |

Full gate on the merged tree (APPSERV Linux, `GIT_CONFIG_NOSYSTEM=1`, `xvfb-run -a npm run gate`):

| Level | Result | Wall time |
| --- | --- | ---: |
| `build:debug` | passed | 25.7 s |
| `lint:all` (includes `lint:test-waits`) | passed | 30.0 s |
| `test` | passed | 52.8 s |
| `test:playwright:smoke` | passed | 203.7 s |
| `test:e2e:smoke` | passed | 187.6 s |

Gate stamped the merged feature HEAD (`dd45641`). Two earlier gate attempts without the Linux prerequisites failed on environment/load
flakes, not branch code: `ofkDiagrams.test.ts` hit Jest's 10 s timeout under full-suite load (14 tests pass focused in 1.59 s; the branch
does not touch the file or its production code), and E2E could not launch without an X display (`DISPLAY` unset; passes under
`xvfb-run -a`). No test assertions or timeouts were weakened.
