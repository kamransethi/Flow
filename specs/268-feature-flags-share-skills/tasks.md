# Tasks: feature-flags-share-skills

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Regression coverage

- [x] T001 Add failing tests for the default-off settings, disabled/enabled Home Share and Skills library surfaces, skills command/panel gating, palette when-clauses, and config live-transition behavior (FR-001, FR-002, FR-003, FR-004; AC-001, AC-002, AC-003, AC-004).
- [x] T002 Add real VS Code E2E assertions for default-off Home surfaces and opt-in behavior (FR-002, FR-003; AC-005).

## Phase 2: Implementation

- [x] T003 Add `flow.home.share.enabled` and `flow.skills.marketplace.enabled` config entries, regenerate schema, and gate Home Share, Home Skills library entry, skills panel/commands and palette entries (FR-001, FR-002, FR-003, FR-004, FR-005; AC-001, AC-002, AC-003, AC-004, AC-006).

## Phase 3: Verification

- [x] T004 Update ADR/docs, run focused Jest and E2E tests, then `npm run gate`; update checklist and spec status only after all checks pass (FR-001, FR-002, FR-003, FR-004, FR-005; AC-001, AC-002, AC-003, AC-004, AC-005, AC-006).
