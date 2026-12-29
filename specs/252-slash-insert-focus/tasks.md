# Tasks: slash-insert-focus

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Reproduce the selection landing spot for every diagram/fence insert and record the root cause in debug.md (FR-001, FR-002)
- [x] T002 Shared fence-insert helper with safe selection landing in fenceInsert.ts; route Mermaid/OpenFlowKit/FENCES commands through it, editable inserts unchanged (FR-002, FR-003, FR-004)
- [x] T003 Text-diagram card opens its inline source editor focused with template selected on diagram:edit-inline (FR-001)

## Phase 2: Verification

- [x] T004 Regression tests slashInsertFocus.test.ts for AC-001, AC-002 and AC-003; slash contract suite still green (FR-001, FR-002, FR-003, FR-004, AC-004)
- [x] T005 flow-review, escaped-defect entry, full gate, serial finish merge/push 0/0 (FR-004, AC-004)
