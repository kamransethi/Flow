# Tasks: deepseek-spec-assessment

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Decision and portable skill home

- [x] T001 Create ADR 0035, set it active, and refresh the generated ADR index/catalog (FR-007, AC-005)
- [x] T002 Move the six development-workflow skills to `.agents/skills/` and update every path reference in `AGENTS.md`, `harness/HARNESS.md`, `harness/README.md` and `harness/docs/WORKFLOW.md` (FR-004, AC-004)
- [x] T003 Extend `harness/checks/lint-docs.js` and its tests to scan `.agents/skills/` while keeping the dogfood product-skill copies under `.opencode/skills/` (FR-004, AC-004)

## Phase 2: Assess-first workflow

- [x] T004 Initialize GitHub Spec Kit with the generic integration pointed at `.agents/skills --skills` and install the upstream `assess` extension unchanged (FR-001, AC-001)
- [x] T005 Add `.agents/skills/flow-assess/SKILL.md` that runs the five upstream stages and dispatches bounded DeepSeek subagents for concept prototyping (FR-002, AC-002)
- [x] T006 Add the two `.ignore` exceptions and verify a smoke assessment writes only under `.specify/assessments/<slug>/` (FR-003, FR-006, AC-003)

## Phase 3: Verification

- [x] T007 Run `npm run lint:docs`, `npm run lint:specs`, `npm run generate:adr-catalog -- --check` and `npm run test:harness` (FR-007, AC-005, AC-006)
- [x] T008 Confirm no file under `src/` or `skills/` changed, then run `npm run gate` on the documentation tier (FR-008, AC-006)
- [x] T009 Confirm `.opencode/agents/flow-wave.md` remains the OpenCode-only unattended runner and no portable `flow-wave` skill copy is created (FR-005, AC-004)
