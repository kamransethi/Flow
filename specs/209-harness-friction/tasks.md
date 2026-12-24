# Tasks: harness-friction

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Worktree scratch and host ergonomics

- [x] T001 Create the `tmp` directory in new worktrees in `harness/bin/start-feature.js` and ensure it in `harness/bin/session-start.js`; tests in `harness/tests/startFeature.test.ts` and `harness/tests/sessionStart.test.ts` (FR-001, AC-001).
- [x] T002 Print the offending `git status --porcelain` entries when the gate passes but cannot stamp, in `harness/bin/gate.js`; test in `harness/tests/gate.test.ts` (FR-003, AC-003).
- [x] T003 Set `NODE_NO_WARNINGS=1` in `harness/githooks/pre-commit` and add the Windows host shell rules block (PowerShell 5.1 syntax, `rg` glob quoting, `rg` empty-result exit 1, stderr caveat, gate duration) to `harness/docs/WORKFLOW.md`; ratchet test asserts the hook line and the docs block (FR-002, FR-009, AC-002, AC-009).
- [x] T004 Add the one-line Windows shell reminder to `.opencode/agents/flow-wave.md` and `.agents/skills/flow-review/SKILL.md`; docs ratchet covers both files (FR-002, AC-002).
- [x] T005 Ignore `.codegraph/` in `.gitignore` and mark `codegraph` optional with the `rg` fallback in the `harness/docs/WORKFLOW.md` command table; harness test asserts `git check-ignore .codegraph` succeeds (FR-011, AC-011).

## Phase 2: Finish-path robustness

- [x] T006 Include conflicted paths and short `git status --short` in the merge-failure error of `harness/lib/finishFeature.js`, captured before `git merge --abort`; conflict test in `harness/tests/finishFeature.test.ts` (FR-004, AC-004).
- [x] T007 Recover a hook-rejected manifest commit in `harness/lib/waveRunner.js` `commitManifest`: unstage `harness/config/waves.json`, print the remediation, return false; test in `harness/tests/waveRunner.test.ts` (FR-005, AC-005).
- [x] T008 Add one `git pull --no-rebase` + retry to `harness/lib/gitPush.js` on a rejected non-fast-forward push, keeping the recovery error otherwise; tests in `harness/tests/gitPush.test.ts` (FR-006, AC-006).

## Phase 3: Feedback fragments

- [x] T009 Add `harness/state/feedback/` with its convention `README.md`, switch `buildFeedbackDigest` in `harness/lib/sessionState.js` to ordered fragment rows and read the folder in `harness/bin/session-start.js`; digest tests in `harness/tests/sessionStart.test.ts` (FR-007, AC-007). <!-- lint-docs-ignore -->
- [x] T010 Migrate the 25 existing rows of `harness/state/HARNESS-FEEDBACK.md` one file per row, remove the old file, and record the migration self-check (row count and verbatim row text preserved) (FR-007, AC-007). <!-- lint-docs-ignore -->
- [x] T011 Update every doc that names the old ledger home (`harness/HARNESS.md`, `harness/README.md`, `harness/docs/WORKFLOW.md`, `.opencode/agents/flow-wave.md`, `.agents/skills/flow-build/SKILL.md`) to the fragment write step; update `harness/tests/factorySkills.test.ts` and `harness/tests/validation.test.ts` (FR-007, AC-007).

## Phase 4: Session handoff fragments

- [x] T012 Add `harness/state/handoffs/` with its convention `README.md`, print the three most recent fragments in `session:start` after STATE.md (`harness/lib/sessionState.js`, `harness/bin/session-start.js`); digest tests in `harness/tests/sessionStart.test.ts` (FR-008, AC-008). <!-- lint-docs-ignore -->
- [x] T013 Migrate the dated `## Now` bullets of `harness/state/STATE.md` into handoff fragments, curate `STATE.md` to the live Now/Next view with the handoffs pointer inside the 40-line budget; docs (`harness/docs/WORKFLOW.md`, `harness/HARNESS.md`, `harness/README.md`, `.opencode/agents/flow-wave.md`, `.agents/skills/flow-build/SKILL.md`) and tests (`harness/tests/factorySkills.test.ts`, `harness/tests/validation.test.ts`, `harness/tests/lintRatchetsDocs.test.ts`) updated (FR-008, AC-008).

## Phase 5: Flaky specs

- [x] T014 Replace fixed `waitForTimeout` waits with polled clipboard/editor assertions in `src/__tests__/e2e/21-copy-paste-markdown.spec.ts`; verify with two headless runs of the spec (FR-010, AC-010).
- [x] T015 Raise or serialize the timeout of `src/__tests__/features/gitSync/gitSyncService.realgit.test.ts` so a parallel gate run cannot time it out; record the measured before/after in `review.md`; verify with two consecutive full `npm test` runs (FR-010, AC-010).

## Phase 6: Verification and finish

- [x] T016 Run every focused harness suite touched above plus `npm run lint:all`; fix what fails (FR-001…FR-011, AC-001…AC-011).
- [x] T017 Mandatory `flow-review` (touches `harness/`, `.opencode/agents/`, `.opencode/skills/`): one bounded reviewer, report appended as a new section of `review.md`, criticals fixed before the gate (FR-001…FR-011).
- [x] T018 Full gate on Windows with `FLOW_PW_PORT=4399`, output to a log in the worktree `tmp` directory, then `npm run feature:finish`; check every task before Status advance (FR-001…FR-011, AC-001…AC-011).
