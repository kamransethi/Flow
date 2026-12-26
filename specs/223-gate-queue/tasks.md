# Tasks: gate-queue

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Add stamp fast-path no-queue and stamp-miss queueing/recheck/release tests first, plus lifecycleQueue log/duplicate test updates (FR-001, FR-002, FR-003, FR-005, FR-006, AC-001, AC-002, AC-004, AC-005)
- [x] T002 Wire standalone gate to the lifecycle queue: async gate, fast path before queue, acquire `command: "gate"`, recheck inside queue, run steps while holding, finally release, signal cleanup, preserve CLI/output/exit codes (FR-001, FR-002, FR-003, FR-006, FR-007, AC-001, AC-002, AC-005, AC-006)
- [x] T003 Add finish→gate re-entrancy token wiring with no reacquire/deadlock and wrong-token fail closed; await async finishFeature; keep wave token path regressions green (FR-004, FR-005, AC-003, AC-004)
- [x] T004 Update ADR 0038, `harness/README.md`, `harness/docs/WORKFLOW.md` and `harness/HARNESS.md` with queue behavior, recovery, transition, rollout metrics and explicit follow-ups for gate:release/release and cleanup/feature:start (FR-009, AC-008)

## Phase 2: Verification

- [x] T005 Add and run real-process concurrency evidence (finish holder + gates/gates), max concurrency = 1, FIFO, all complete (FR-008, AC-004, AC-007)
- [x] T006 Add and run failure-injection tests: step failure release, release failure, corrupt/unwritable queue, dead holder/waiter, wrong token, env-token no bypass, deterministic SIGINT/abort ticket cleanup (FR-007, AC-006)
- [x] T007 Run focused harness tests and record exact commands/results (FR-008, AC-001, AC-002, AC-003, AC-004, AC-005, AC-006, AC-007)
- [x] T008 Run `lint:docs`, `lint:specs`, `lint:adr-catalog`, `lint:all`, mandatory `flow-review` and record results in `review.md` (FR-008, FR-009, AC-007, AC-008)
- [x] T009 Run full `npm run gate` on committed HEAD and record results (FR-008, AC-007)
- [x] T010 Write handoff/feedback fragments, check all tasks/checklist, set Status, finish Phase 2 alone preserving local commits, record cost.md (FR-009, AC-008)
