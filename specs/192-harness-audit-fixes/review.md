# Review — Harness audit fixes and owner guide

- **Base SHA**: `6c4e6cf` (develop at branch start).
- **Reviewed implementation**: `c9b2443`; fixes re-reviewed at `3fff742` (HEAD before the final status/review commit).
- **Reviewer**: one bounded fresh subagent (session `ses_d6682dd50ffe4davATGAtWJX7F`), report-only, no edits and no subagents; the same session re-reviewed the fix diff.
- **Scope**: `git diff 6c4e6cf..c9b2443` plus fix diff `c9b2443..3fff742`; checked independently against spec 192 and the connected harness code and tests.
- **Files inspected**: `harness/lib/finishFeature.js`, `harness/tests/finishFeature.test.ts`, `harness/checks/lint-specs.js`, `harness/tests/lintSpecs.test.ts`, `harness/checks/lint-docs.js`, `harness/tests/lintDocs.test.ts`, `harness/lib/sessionState.js`, `harness/README.md`, `harness/HARNESS.md`, `harness/docs/WORKFLOW.md`, `docs/adr/0019-harness-lifecycle-and-acceptance.md`, `harness/bin/finish-feature.js`, `harness/bin/wave-finish.js`, `AGENTS.md`, `specs/191-bpmn-context-menu/spec.md`, `specs/191-bpmn-context-menu/acceptance/bpmn-context-menu.{md,frames.json,evidence.json}`, `specs/192-harness-audit-fixes/*`.

## Findings

| Severity | Location | Finding | Resolution |
| --- | --- | --- | --- |
| medium | `harness/lib/finishFeature.js:112` (`recordState`) | State recording is unguarded after the merge; a write/commit failure leaves `develop` merged with raw errors and a retry reports "nothing was merged". | Wrapped post-merge `recordState(basePath)` with a recovery error naming the kept merge/worktree and files to fix/commit; added the missing-`COSTS.md` failure test (`3fff742`). Re-review resolved. |
| low | `AGENTS.md:128`, `harness/bin/finish-feature.js:4`, `harness/bin/wave-finish.js:4`, `harness/docs/WORKFLOW.md:262`, `docs/adr/0019-harness-lifecycle-and-acceptance.md:53`, `harness/HARNESS.md:108` | Stale finish-order wording still put cost recording before merging. | Updated all remaining references to merge first, then cost row/branch notes on `develop` (`3fff742`). Re-review resolved. |
| low | `harness/tests/finishFeature.test.ts:144` | No-base-checkout test did not assert the cost row landed on `develop` or that branch notes were deleted. | Added assertions for both, plus the post-merge failure test (`3fff742`). Re-review resolved. |
| low | `specs/192-harness-audit-fixes/checklist.md:7`, `tasks.md:11` | Gate-green checklist/tasks were checked while the spec was still `In progress` and before the gate. | Spec set to `Implemented (2026-12-21)` in the final commit; `npm run gate` runs on that final committed HEAD before `feature:finish`. |
| low | `specs/192-harness-audit-fixes/tasks.md` | The re-review fixes were not listed as a task. | Added checked T006 covering the post-merge guard, tests and wording (`3fff742`). |

Re-review verdict: no critical, high or medium issues; all findings resolved or finalized by the final commit and gate.

## Tests and evidence

- Focused: `npm test -- harness/tests/finishFeature.test.ts harness/tests/lintSpecs.test.ts harness/tests/lintDocs.test.ts harness/tests/sessionStart.test.ts` — 4 suites, 58 tests passed; after review fixes `npm test -- harness/tests/finishFeature.test.ts` — 10 tests passed.
- Full harness: `npm test -- harness/tests` — 28 suites, 338 tests passed (before the review-fix commit; gate reruns Jest).
- `npm run lint:all` OK; `npm run lint:docs` OK (86 files); `npm run lint:specs` OK (12 specs); `npm run lint:acceptance` OK (7 checklists, 31 complete items); `npm run generate:adr-catalog -- --check` up to date (27 ADRs).
- Final commit is gated with `npm run gate` on the exact committed HEAD before `feature:finish`.

## Residual risk

- Two `feature:finish` runs at the exact same moment still contend for the shared `develop` checkout; the ledger conflict itself is removed by recording after merge.
- `lint:specs` still accepts a concrete first line as Understanding; it is a presence/concreteness heuristic, not semantic grading.
