# Tasks: reviewer-validation-fixes

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Allow both reviewer agents to edit their artifact under `specs/*/` and `.opencode/worktrees/*/specs/*/` (FR-001)
- [x] T002 Add the existing-test/spec conflict check to the flow-review skill and `flow-reviewer`, and make shell guidance host-agnostic across the skill, both reviewers, `flow-wave` and `WORKFLOW.md` (FR-002, FR-003)
- [x] T003 Make advisory spec review reliably invoked: required dispatch in `flow-build`, checklist scaffold item, non-failing `lint:specs` advisory notice (FR-004)
- [x] T004 Add worktree session-Location guidance to `flow-build`, `WORKFLOW.md` and `feature:start` output, and record the 281 retro gaps in this spec and the feedback fragment (FR-005)
- [x] T005 Update/add harness tests for permissions, stale-test guidance, portable shell rules, spec-review dispatch/scaffold/advisory notice and worktree Location guidance (FR-001, FR-002, FR-003, FR-004, FR-005, AC-001, AC-002, AC-003, AC-004, AC-005)
- [x] T006 Dispatch `flow-spec-reviewer` on this spec before the remaining implementation and have it write `spec-review.md` itself (FR-006, AC-001)
- [x] T007 Run focused harness checks, `npm run lint:all`, `npm run check:review-model`, dispatch `flow-reviewer` to write `review.md` itself, then run `npm run gate` (FR-006, AC-006)

## Phase 2: Finish

- [x] T008 Update spec status, write handoff and feedback, check tasks, and run `npm run feature:finish` (FR-005, FR-006, AC-005, AC-006)
