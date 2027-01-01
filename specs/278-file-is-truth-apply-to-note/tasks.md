# Tasks: file-is-truth-apply-to-note

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Add shared open metadata fields and `BLOCK_APPLY_RESULT` host→panel contract (FR-003, FR-004)
- [x] T002 Implement `blockSourceApply.ts` fence parser/hash/exact inline WorkspaceEdit/external direct write/composition/conflict UI result/Undo toast (FR-001, FR-002, FR-004, FR-005) <!-- lint-docs-ignore -->
- [x] T003 Wire drawing, spreadsheet, BPMN, DMN and Form handlers to full-screen Active panels and direct Apply (FR-001, FR-002, FR-003, FR-004)
- [x] T004 Pass source metadata from LinkedContentNode/renderers and render panel conflict errors in drawing/modeler/spreadsheet panels (FR-003, FR-004)

## Phase 2: Verification

- [x] T005 Add Jest coverage for parser/CRLF/frontmatter, unique unchanged block, conflict stop, undo, composition, external write/conflict and handler saves (FR-006, AC-004)
- [x] T006 Add real VS Code E2E journeys for inline apply, external self-write, conflict UI and full-screen geometry, capture and view evidence screenshots (FR-006, AC-001, AC-002, AC-003)
- [x] T007 Write spec/plan/tasks/checklist/review/cost, CHANGELOG/docs update, handoff and branch proof; run focused checks, lint:all, E2E and acceptance reverify; push spec-only artifacts to develop for cross-machine comparison (FR-007, AC-005)
