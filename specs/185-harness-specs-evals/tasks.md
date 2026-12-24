# Tasks: harness specs and eval framework

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Durable specs foundation (P0)

- [x] T001 Copy the surviving graph-3d mockup into `specs/183-graph-3d-cinematic/`, mark lost 181/182/184 mockups `(not retained)`, update spec/acceptance metadata, and migrate the CLI evaluation/spike notes to `specs/186-cli-evaluation/` (FR-001, AC-001)
- [x] T002 Make `mockup:new` copy mockup HTML into the spec folder, extend `lint:specs` and `lint:acceptance` for tmp refs/mockup paths/spec-kit traceability/Implemented tasks, and extend `lint:docs` scanning plus npm/node command checks; fix stale WORKFLOW/ACCEPTANCE/README/AGENTS/skill docs (FR-002, FR-004, AC-002, AC-004)
- [x] T003 Add regression tests for the expanded linters, acceptance metadata validation and mockup copy behavior (FR-002, FR-004, AC-002, AC-004)

## Phase 2: Spec Kit-style scaffold (P1)

- [x] T004 Add `harness/lib/specs.js`, `harness/bin/spec-new.js`, `npm run spec:new`, scaffold tests and spec-kit docs in `WORKFLOW.md § Spec lifecycle` and `flow-build` (FR-003, FR-004, AC-003, AC-004)

## Phase 3: Tracked agent eval suite (P2)

- [x] T005 Add `harness/evals/` tasks/rubric/README, `harness/lib/agentEval.js`, `harness/bin/agent-eval.js`, `npm run eval:agent`, and `harness/tests/agentEval.test.ts` including the fake-agent isolated trial test (FR-005, AC-005)
- [x] T006 Verify all checks (`lint:specs`, `lint:docs`, `lint:acceptance`, `eval:agent -- check`, targeted Jest), check every task here, set spec status Implemented, commit and run `npm run gate` (FR-006, AC-006)
