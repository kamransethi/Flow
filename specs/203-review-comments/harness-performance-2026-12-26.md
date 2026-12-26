# Harness performance check — spec 203 review-comments (2026-12-26)

Verification feature run on branch `verify-review-comments` (base `f1b2d33`, worktree `.opencode/worktrees/verify-review-comments`), owned end-to-end for Kamran with Pepper answering routine cards. No observability code was added in this run.

- **Change on branch**: documentation-only verification + one spec correction. No production code gap found.
- **Gap fixed**: FR-009/AC-008 said `flow comments` missing note exits 0; code (`src/cli/program.ts:374`), help (`src/cli/help.ts:83`), docs site, and test all use exit 1, matching `flow doc`. Pepper decision: keep exit 1 and correct `spec.md`, `assessment.md`, `plan.md`.
- **Flow-review trigger**: not triggered. Only `specs/203-review-comments/*.md` and `harness/state/{handoffs,feedback}/*.md` change; no `harness/` code, `src/shared/`, message contract, or trust-boundary change.

## Fact-check (verified this session)

- Git/worktree/queue before start: `develop` clean at `f1b2d33`, `origin/develop...develop` 0/0, only the main worktree, queue tickets 0.
- Spec 203 files present: `spec.md` Status `Implemented (2026-12-22)`, `tasks.md` T001–T029 checked, `checklist.md` checked, `review.md`/`cost.md` present.
- Implementation present and wired: `src/shared/reviewComments.ts`, `src/shared/markdownCode.ts`, `src/webview/extensions/obsidianComment.ts` + `.css`, `src/webview/features/reviewTab.ts`, `src/core/graph/queries/reviewComments.ts`, `src/shared/toolCatalog.ts`, `src/features/llm/languageModelTools.ts`, CLI `comments`, settings `review.commentAuthor`/`SETTINGS_USE_GIT_NAME`, `syntaxRegistry` `review-comments`, generated skill/tool contribution.
- Static inspection matched FR-001–FR-011 / AC-001–AC-010 with the one exit-code documentation discrepancy above; focused acceptance suites and Playwright spec below confirm no behavioral gap found.

## Wall-clock timings (local `-05:00`, 2026-12-26)

| Phase | Start | End | Duration | Result |
| --- | --- | --- | ---: | --- |
| Fact-check (spec, code, git/worktree/queue) | 10:52:42 | 10:54:11 | 1m29.6s | Spec 203 complete; one doc gap found |
| Plan/card wait (2 cards; first gap answer unanswered) | 10:54:12 | 11:08:22 | 14m11s | Plan approved; gap decision: keep exit 1, fix spec |
| Worktree creation (`feature:start -- verify-review-comments --spec specs/203-review-comments`) | 11:08:22.97 | 11:08:26.54 | 3.6s | Worktree created, deps linked |
| Focused Jest (15 files, `--runInBand`) | 11:08:31.46 | 11:08:39.99 | 8.5s | 15 suites / 204 tests passed |
| Focused Playwright attempt 1 | 11:08:42.39 | 11:08:43.30 | 0.9s | Failed: fresh worktree missing generated `settingsPanel.generated.css` |
| Focused Playwright rerun (`build:webview:debug` + `build:playwright-harness` + `review-comments.spec.ts`) | 11:08:46.92 | 11:09:02.02 | 15.1s | 2 passed (5.4s test runtime) |
| Standalone `lint:all` | 11:09:03.65 | 11:09:26.98 | 23.3s | Green |
| Spec gap edit + commit `b1efd9e` | 11:09:27 | 11:09:43.35 | ~16.4s | 5 lines changed in 3 spec docs |
| Standalone queued `npm run gate` (doc tier) | 11:09:45.32 | 11:10:50.02 | 64.7s | Green; HEAD `b1efd9e` stamped (tier `documentation`) |
| Full levels run manually on same clean HEAD (stamp-miss doc branch; not queued) | 11:10:55.53 | 11:18:07.06 | 7m12s | All 5 levels green |
| Measurement artifact + feedback + handoff write + commit `5a7916d` | 11:18:16 | 11:19:00.50 | 44.5s | Commit invalidates doc stamp; finish reruns doc-tier gate |
| `feature:finish` queued (finish hold, internal gate rerun) | 11:19:02.77 | 11:20:16.56 | 73.8s | Green; fast-forward merged, cost row `506ac86`, worktree removed, pushed `develop` |
| Finish-state verification (clean tree, ahead/behind, queue, worktree/branch) | 11:20:16.56 | 11:20:19.39 | 2.8s | Clean, 0/0 vs `origin/develop`, queue 0, only main worktree/develop branch |
| Develop tail artifact update + docs-tier checks + commit/push | see tail section | see tail section | — | Measurement-only develop tail commit |

## Focused acceptance evidence

Exact focused Jest command:

```text
npx jest src/__tests__/shared/reviewComments.test.ts src/__tests__/shared/reviewCommentsMask.test.ts src/__tests__/editor/obsidianComment.test.ts src/__tests__/shared/reviewCommentSurfaces.test.ts src/__tests__/editor/handlers/settings/reviewCommentAuthor.test.ts src/__tests__/editor/reviewCommentPayload.test.ts src/__tests__/webview/features/reviewComments.test.ts src/__tests__/webview/features/reviewTab.test.ts src/__tests__/features/llm/reviewCommentsTool.test.ts src/__tests__/core/graph/reviewCommentsQuery.test.ts src/__tests__/cli/reviewCommentsCli.test.ts src/__tests__/webview/utils/reviewCommentExport.test.ts src/__tests__/services/markdownSyntax/flowMarkdownSkill.test.ts src/__tests__/shared/toolCatalog.test.ts src/__tests__/shared/editorCommandMeta.test.ts --runInBand
```

- Result: **15 suites passed, 204 tests passed** (`8.5s` wall). Log: worktree job scratch `focused-jest.log`.
- Coverage by AC: parser/masking `reviewComments.test.ts` + `reviewCommentsMask.test.ts` (AC-001); round-trip/parity `obsidianComment.test.ts` (AC-002); surfaces `reviewCommentSurfaces.test.ts` + `reviewCommentExport.test.ts` (AC-003); settings `reviewCommentAuthor.test.ts` + `reviewCommentPayload.test.ts` (AC-004); commands `reviewComments.test.ts` (AC-005/AC-009); Review tab/markers `reviewTab.test.ts` (AC-006); LM tool/query `reviewCommentsTool.test.ts` + `reviewCommentsQuery.test.ts` + `toolCatalog.test.ts` (AC-007); CLI `reviewCommentsCli.test.ts` (AC-008); skill `flowMarkdownSkill.test.ts` (AC-010); command metadata `editorCommandMeta.test.ts`.
- Focused Playwright: `npm run build:webview:debug`, `npm run build:playwright-harness`, `npx playwright test review-comments.spec.ts` — **2 passed** (selection/block-menu add, Review tab list/jump/edit/resolve/count/copy prompt, keyboard marker, empty state). Log: worktree job scratch `playwright-review-comments.log`.
- Note: the first harness-build attempt failed because a fresh worktree has no generated `settingsPanel.generated.css`; running `build:webview:debug` first generated it. This is a harness bootstrap friction, not a spec 203 defect.

## Standalone gate and full-level timings

Standalone queued gate (`npm run gate`, doc tier, stamp-miss commit `b1efd9e`):

| Stage | Duration | Result |
| --- | ---: | --- |
| lint:docs | 1.5s | passed |
| lint:specs | 0.4s | passed |
| lint:acceptance | 0.7s | passed |
| lint:evals | 0.4s | passed |
| lint:adr-catalog | 0.4s | passed |
| test:harness | 60.4s | passed |
| **Total wall** | **64.7s** | Green; HEAD stamped, tier `documentation` |

Queue log: `gate-queue: acquired for verify-review-comments into develop after 0.0s (pid 9344).` Log: worktree job scratch `standalone-gate.log`; gate output file `C:\Users\DK\AppData\Local\Temp\flow-gate-verify-review-comments.log`.

Full levels on the same clean doc-only HEAD (Flow `validation.json` selects the documentation tier for doc-only changes, so `npm run gate` cannot run the full levels; these were run manually and are not queued):

| Level | Duration | Result |
| --- | ---: | --- |
| build:debug | 27.5s | passed |
| lint:all | 22.7s | passed |
| test (Jest) | 101.8s | 849 passed suites + 1 skipped (850 total); 9378 passed tests, 40 skipped, 3 todo |
| test:playwright:smoke | 119.4s | 192 passed, 1 skipped (Playwright: 1.9m) |
| test:e2e:smoke | 153.5s | 10 passed (Playwright: 2.5m) |
| **Sequence wall** | **7m12s** | All green; stage sum 424.9s |

Logs: worktree job scratch `full-build.log`, `full-lint.log`, `full-test.log`, `full-pw-smoke.log`, `full-e2e-smoke.log`.

## Baseline comparison (spec 223, commit `fb72ee0`, full gate)

| Metric | Spec 223 baseline | This run | Note |
| --- | ---: | ---: | --- |
| build:debug | 27.8s | 27.5s | Similar; this run was doc-only |
| lint:all | 24.0s | 22.7s | Similar |
| Jest | 78.4s (849 suites / 9377 tests) | 101.8s (849 passed + 1 skipped suites / 9378 passed) | Slower by 23.4s; single sample, likely PC load/cache state |
| Playwright smoke | 128.4s | 119.4s | Faster by 9.0s |
| E2E smoke | 189.9s | 153.5s | Faster by 36.4s; E2E timing variance |
| Queued gate | Full gate on code commit, stamped HEAD | Doc-tier gate queued 64.7s; full levels manual and unqueued | Flow tier rule for doc-only branch; not a like-for-like queued full gate |
| Finish rerun | User brief: fa7e1cd build 34.0s, lint 32.4s; `specs/223-gate-queue/review.md` does not list separate finish stage timings | 73.8s finish wall (doc-tier gate rerun stages 61.2s + merge/cost/cleanup/push) | Finish rerun here is doc-tier gate on artifact commit `5a7916d` |

Confounders: single sample; machine load; cache warmth (focused build warmed `dist`/harness before full levels); doc-only vs code change; standalone gate vs manual full-level execution; different validation tier; baseline full gate was on a harness/test code change, this branch is documentation-only.

## Queue metrics (first-10 queued runs log)

| Run | Command | Ticket position | Holder | Wait | Holder duration | Contention | Stale reclamations | Owner interventions |
| --- | --- | ---: | --- | ---: | ---: | --- | ---: | --- |
| Standalone gate | `gate` | 1 (queue empty) | self (pid 9344) | 0.0s | 64.7s | None | 0 | 2 cards before work (1 unanswered follow-up) |
| Finish | `feature:finish` | 1 (queue empty) | self (pid 5252) | 0.0s | 73.8s | None | 0 | None during finish |

Queue ended clean before start (tickets 0), after standalone gate (tickets 0), and after finish (tickets 0, quarantine 0). Queue directory: `.git/flow-lifecycle-queue/v1/`.

## Failures, retries, and contention

- Focused Playwright attempt 1 failed in 0.9s on missing generated `settingsPanel.generated.css` in a fresh worktree; fixed by `npm run build:webview:debug` before harness build. Retry passed.
- No Jest/lint/gate/E2E failures; no stamp refusal; no queue wait/contention; no stale reclamations.
- First approval card returned gap decision as Unanswered; a second card resolved it (Keep exit 1; fix spec).

## Observability gaps and proposed separate spec (not implemented here)

1. **No structured run ledger**: queue and gate emit human-readable lines only; no run id, JSONL event log, or machine-readable record joining queue wait, holder duration, stage durations, tier, stamp, merge, push, and cleanup.
2. **No first-10 summary**: rollout metrics (queued count, wait p50/max, holder duration, first-pass rate, contention failures, stale reclamations, owner interventions) must be assembled by hand from console output; logs live in OS temp named only by worktree basename.
3. **Finish sub-phases not timed**: finish logs queue acquisition and gate steps, but not merge, cost-row commit, `npm install`/`npm test` on develop, worktree cleanup, or push durations.
4. **Full-tier verification on doc-only branches**: `npm run gate` selects the documentation tier from changed paths, so a doc-only verification branch cannot produce a queued full-gate measurement; full levels must be coordinated manually and cannot be attributed to the queue.
5. **Card wait not in harness state**: plan/card wait is only in the session transcript.

Proposed separate minimal spec (no production code, no new dependency): append one JSONL event per gate/finish run under `<git-common-dir>/flow-lifecycle-queue/v1/runs.jsonl` (run id, command, branch/base, ticket position, wait ms, holder pid/command, stage name/ms/ok, tier, stamp head, merge/push/cleanup ms, outcome), plus a small summary script for the first-10 queued metrics and an optional explicit full-tier verification flag documented in the queue spec. Keep the ledger off the critical path and bounded/pruned so it does not add timing noise or merge conflicts.

## Residual risks and follow-ups

- Spec 203 `review.md` claims (full Jest, visual, browser, acceptance) are historical claims; this run independently verified focused Jest, focused Playwright review-comments, `lint:all`, doc-tier gate, and the five full levels manually, but did not rerun `test:visual` or full Playwright/E2E suites (unchanged webview/shared code; doc-only branch).
- Historical residual risks from `specs/203-review-comments/review.md` remain unchanged: CRLF round-trip asserts line structure rather than full byte equality; blank-editor recovery covered through non-empty comment-node rendering rather than a dedicated recovery test.
- Queue contention/stale-reclamation/signal paths were not exercised by this run (queue was empty throughout).
- Flow's validation manifest intentionally runs documentation tier for doc-only branches; a true queued full-gate measurement needs a code change or the proposed explicit full-tier verification path.

## Finish, merge, and push (completed after finish; develop tail update)

- **Finish** (`npm run feature:finish -- verify-review-comments` run from main checkout, alone): `finish-queue: acquired for verify-review-comments into develop after 0.0s (pid 5252).` Finish hold included doc-tier gate rerun on artifact commit `5a7916d`: lint:docs 1.5s, lint:specs 0.4s, lint:acceptance 0.7s, lint:evals 0.4s, lint:adr-catalog 0.4s, test:harness 57.8s (stages 61.2s); HEAD `5a7916d` stamped. Total finish wall **73.8s**.
- **Merge**: fast-forward `verify-review-comments` into `develop` at `5a7916d`. Duplicate `npm test` on `develop` skipped per fast-forward rule. Cost row appended in commit `506ac86` (`chore(state): record the cost of verify-review-comments`).
- **Cleanup**: removed worktree `verify-review-comments`; deleted branch `verify-review-comments`; main checkout only worktree, `develop` only local branch.
- **Push**: `Pushed develop to origin.` Verified `origin/develop...develop` ahead/behind **0/0** at `506ac86`; working tree clean; queue tickets 0; quarantine 0.
- **Total cycle through finish verification**: 10:52:42.3 → 11:20:19.4 = **27m37s** (including 14m11s card wait).
- **Finish queue row**: ticket position 1, queue empty, wait 0.0s, holder self (pid 5252), holder duration 73.8s, contention none, stale reclamations 0, owner interventions 0 during finish.
- Log: main checkout job scratch `finish-verify-review-comments.log`.
- **Develop tail commit**: a measurement-only commit after finish updates this artifact with the finish/merge/push timings above (subject `docs(spec): record review-comments verification finish timings`); documentation-tier checks were run on `develop` before committing and pushing it. The final `origin/develop...develop` remains 0/0 after the tail push.
