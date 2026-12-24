# Tasks: agent-factcheck-cards

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Add contract assertions for fact-checking and card questions to `harness/tests/factorySkills.test.ts`, watch them fail (FR-004, AC-001, AC-002)
- [x] T002 Update `AGENTS.md` STOP items 2 and 6 with the fact-check and structured question-card standing orders (FR-001, FR-002)
- [x] T003 Update `.agents/skills/flow-build/SKILL.md` §1 and §3 with the fact-check step and assumption paraphrase procedure (FR-003, AC-003)

## Phase 2: Verification

- [x] T004 Run focused Jest and `lint:docs`, complete `flow-review` for the `harness/` test change, run the gate and record evidence (FR-004, AC-004)
