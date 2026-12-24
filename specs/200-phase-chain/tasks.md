# Tasks: phase-chain

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Add `tasks` validation and the phase kickoff message to `harness/lib/waveQueue.js`, keeping wave entries byte-identical in behavior (FR-001, FR-002)
- [x] T002 Add the phase rules to `.opencode/agents/flow-wave.md`: only the listed task ids, review appended to the owning spec's `review.md`, spec status only when no unchecked task remains, one bounded `flow-review` reviewer allowed on mandatory triggers, and the final phase's develop-side tail from the main checkout (FR-003, FR-004)
- [x] T003 Rewrite the "one session per phase" paragraph in `harness/docs/WORKFLOW.md § Branching and worktrees` into the chained form and extend `§ Refactor wave chain`, `AGENTS.md`, `harness/HARNESS.md`, `harness/README.md` and `.agents/skills/flow-build/SKILL.md` with the same rule (FR-005, FR-006)
- [x] T004 Enqueue spec 198 Phases B–D as three `pending` entries in `harness/config/waves.json` with the exact ids, tasks, branches and spec/plan paths from FR-007 (FR-007)

## Phase 2: Verification

- [x] T005 Extend `harness/tests/waveQueue.test.ts` for the `tasks` schema, both kickoff messages, and a repo-manifest contract test asserting the three enqueued spec-198 entries (exact ids, tasks, titles, branches, spec/plan paths; each status is `pending`, `running` or `done` — never a fixed `pending`, which would fail inside a phase's own gate) (FR-001, FR-002, FR-007, AC-001, AC-004)
- [x] T006 Add the phase-entry `runNext` launch test to `harness/tests/waveRunner.test.ts` and the doc/agent contract assertions to `harness/tests/factorySkills.test.ts` (FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, AC-002, AC-003)
- [x] T007 Run focused Jest, `lint:docs`, `lint:specs`, the mandatory `flow-review` (touches `harness/` and `.opencode/agents/`), then `npm run gate` (FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007, AC-001, AC-002, AC-003, AC-004, AC-005)
- [x] T008 Run `npm run feature:finish`, then from the main checkout on `develop`: `npm run wave:next -- --dry-run` (expect the `spec-198-b` command), then `npm run wave:next` to start Phase B; report the log paths and the failure recovery command (FR-008, AC-005). Phase B was completed by a separate session (`3a279de`) and marked `done` (`0f144d4`); dry-run then showed `spec-198-c` and `npm run wave:next` started Phase C (`de81c60`, pid 31764, log path printed by `wave:next`, recovery `npm run wave:finish -- spec-198-c`)
