# Tasks: three-machine-sync

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Add three-machine sync section to AGENTS.md (FR-001, AC-001)
- [x] T002 Add session:start sync warning with harness test (FR-002, AC-002)
- [x] T003 Store git hooks executable; add /opt/vscode/code E2E candidate (FR-003, FR-004, AC-003, AC-004)
- [x] T004 Preserve MacBook spec-221 branch note byte-identical (FR-005, AC-005)

## Phase 2: Verification

- [x] T005 Focused harness test, mode/hash checks, then full gate (FR-001, FR-002, FR-003, FR-004, FR-005, AC-001, AC-002, AC-003, AC-004, AC-005)
- [x] T006 Finish against fresh origin, relay push, verify 0/0, sync sweep (FR-001, AC-001)
