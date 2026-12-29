# Tasks: page-view

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Implement frontmatter opt-in helper and page plan/decorations plugin with toolbar toggle and presentation mutual exclusion (FR-001, FR-002, FR-003, FR-004)
- [x] T002 Implement Word/PDF page breaks, collapsed breaks and Word footer page numbers (FR-005, FR-006, FR-007)
- [x] T003 Document page view and authored vs physical page numbers (FR-007)

## Phase 2: Verification

- [x] T004 Page view unit/editor tests: layout, labels, empty/leading dividers, delete+undo, presentation exclusion, toggle events (FR-001, FR-002, FR-003, FR-004; AC-001, AC-002, AC-003, AC-004)
- [x] T005 Export tests: page splitting, no-divider unchanged, real DOCX OOXML page breaks/footer checks, PDF break CSS (FR-005, FR-006, FR-007; AC-005, AC-006, AC-007)
- [x] T006 Focused tests, `npm run build:debug` and `npm run lint:all` green; `npm run gate` attempted but halted on unrelated pre-existing Jest failures; light/dark screenshots not captured (residual) (FR-003; AC-001)
