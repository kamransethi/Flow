# Tasks: home-share-flag

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Regression coverage

- [x] T001 Add failing tests for the default-off setting, disabled/enabled Home snapshots and badge behavior, Home remote-check gating, and unchanged explicit commands (FR-001, FR-002, FR-003, FR-004, FR-005; AC-001, AC-002, AC-003, AC-005).
- [x] T002 Add real VS Code E2E assertions for default-off and setting-enabled Home surfaces (FR-002, FR-003; AC-004).

## Phase 2: Implementation

- [x] T003 Add the hidden default-off config setting and gate Home share model, source reads, badge, and automatic remote checks; preserve explicit share commands (FR-001, FR-002, FR-003, FR-004, FR-005; AC-001, AC-002, AC-003, AC-005).

## Phase 3: Verification

- [x] T004 Run focused Jest and E2E tests, refresh existing acceptance evidence, then `npm run gate`; update this checklist and spec status only after all checks pass (FR-001, FR-002, FR-003, FR-004, FR-005; AC-001, AC-002, AC-003, AC-004, AC-005).
