# Tasks: harness-session-audit

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Write the assessment report `specs/199-harness-session-audit/audit.md` (FR-007)
- [x] T002 Add `harness/checks/lint-encoding.js` scanning changed text files for U+FFFD and newly introduced BOMs (FR-001)
- [x] T003 Wire the check into `harness/githooks/pre-commit` (`--staged`) and `package.json` (`lint:encoding` in `lint:all`) (FR-002)
- [x] T004 Add the `git add -N` hint to `harness/checks/check-untracked-imports.js` and the `EXTRA_HANDLER_FILES` hint to `harness/checks/lint-message-contracts.js` (FR-004)
- [x] T005 Add the STATE.md line-budget warning (36/40 lines) to `harness/lib/sessionState.js` (FR-005)
- [x] T006 Update `harness/docs/WORKFLOW.md`, `harness/HARNESS.md` and `AGENTS.md`: PowerShell UTF-8 rule, check list, hook sentence, Enforced row, one-session-per-phase norm (FR-002, FR-003, FR-006)
- [x] T007 Remove the stale diagramCustomEditors retry line from `harness/state/STATE.md` on `develop` with the docs-tier gate (FR-008)

## Phase 2: Verification

- [x] T008 Add `harness/tests/encodingCheck.test.ts` fixtures for AC-001 and the wiring assertions for AC-002 (FR-001, FR-002, AC-001, AC-002)
- [x] T009 Extend `harness/tests/sessionStart.test.ts` for the line-budget warning and `harness/tests/untrackedImports.test.ts` for the `git add -N` hint (FR-004, FR-005, AC-004, AC-005)
- [x] T010 Extend `harness/tests/factorySkills.test.ts` for the WORKFLOW sentences and the message-contracts hint (FR-003, FR-004, FR-006, AC-003, AC-004)
- [x] T011 Run focused Jest, `lint:docs`, `lint:specs`, mandatory `flow-review`, then `npm run gate` (FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007, FR-008, AC-001, AC-002, AC-003, AC-004, AC-005, AC-006, AC-007)
