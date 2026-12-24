# Tasks: worktree-tmp-cleanup

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Rework `harness/lib/worktreeCleanup.js` cleanup to trash-rename, prune, branch delete and trash-wide sweeps, plus orphan recovery and lazy deleted branch cleanup (FR-001, FR-002).
- [x] T002 Report a kept worktree reason in `harness/lib/finishFeature.js` (FR-003).
- [x] T003 Add `harness/lib/scratch.js` clearing repo scratch and done-wave logs, and call it from `harness/bin/session-start.js` (FR-004).
- [x] T004 Update `harness/docs/WORKFLOW.md` for deferred worktree removal and session-start scratch clearing (FR-005).

## Phase 2: Verification

- [x] T005 Add cwd-lock regression and orphan/trash tests to `harness/tests/cleanWorktrees.test.ts` and `harness/tests/finishFeature.test.ts`, add `harness/tests/scratch.test.ts` and a session-start CLI test (FR-001, FR-002, FR-003, FR-004, AC-001, AC-002, AC-003, AC-004).
- [x] T006 Run focused harness tests, `lint:specs`, `lint:docs`, and the gate; check tasks (FR-001, FR-002, FR-003, FR-004, FR-005, AC-001, AC-002, AC-003, AC-004, AC-005).
