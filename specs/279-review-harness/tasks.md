# Tasks: review-harness

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Reviewer agents and policy

- [x] T001 Add `.opencode/agents/flow-reviewer.md` and `.opencode/agents/flow-spec-reviewer.md` pinned to `openrouter/~z-ai/glm-flash-latest` with read-only permissions and artifact edit exceptions; keep `flow-wave.md` (FR-001, FR-005, AC-001, AC-006)
- [x] T002 Add `harness/lib/reviewPolicy.js` and `harness/checks/lint-review.js` implementing trigger matching, metadata parsing, base/head coverage and verdict rules; add `lint:review` to `package.json` and `harness/config/validation.json` (`always` and `documentation.levels`, not `lint:all`) (FR-002, AC-002, AC-003)

## Phase 2: Model preflight

- [x] T003 Add `harness/lib/reviewerModel.js` and `harness/bin/check-review-model.js`; add `check:review-model` script; wire status/warning into `session:start` and fail-fast into `wave:next` (FR-003, AC-004)

## Phase 3: Skills, docs and tests

- [x] T004 Update `flow-review`, `flow-build`, `flow-wave`, `AGENTS.md`, `harness/HARNESS.md`, `harness/docs/WORKFLOW.md` and `harness/README.md` for named reviewer agents, metadata block, `lint:review`, `check:review-model` and advisory spec review (FR-004, FR-005, AC-005, AC-006)
- [x] T005 Add `harness/tests/lintReview.test.ts` and `harness/tests/reviewerModel.test.ts`; update `sessionStart`, `validation`, `factorySkills`, `harnessHygiene` and `waveRunner` tests (FR-006, AC-001, AC-002, AC-003, AC-004, AC-005, AC-006)

## Phase 4: Verification

- [x] T006 Run focused harness tests, `lint:docs`, `lint:specs`, `check:review-model`; run the mandatory `flow-reviewer` review and record `specs/279-review-harness/review.md` <!-- lint-docs-ignore -->; run `npm run gate` and `npm run feature:finish` (FR-002, FR-004, AC-007, AC-008)
