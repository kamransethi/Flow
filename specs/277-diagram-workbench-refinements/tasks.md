# Tasks: diagram-workbench-refinements

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Workbench chrome and interactions

- [x] T001 Move Save/Apply, Edit in IDE and Copy SVG into the header toolbar, replace the bottom save bar with a header status pill (`role=status`, `aria-live`) and non-blocking save-error banner, and add shortcut/opening tooltips (FR-001, FR-011)
- [x] T002 Enable plain wheel zoom with normalized deltas and persisted zoom, add Copy SVG feedback, and show a neutral empty state with a textarea placeholder for blank source (FR-002, FR-008, FR-009, FR-010)
- [x] T003 Add the leading source-fold toggle with localStorage persistence and replace CSS resize with the `bindSidePanelResizer` divider (FR-003, FR-004)
- [x] T004 Rename to Edit in IDE, add the inline Save/Revert/Cancel guard, collapse the source pane on open, and keep file mode direct (FR-005)
- [x] T005 Make line problems clickable to expand/focus/select the source line (FR-006)
- [x] T006 Add `TEXT_DIAGRAM_RELOAD` plus host reload handlers for linked files and inline notes, and the Reload from disk/note conflict action (FR-007)

## Phase 2: Verification and evidence

- [x] T007 Update and extend Playwright/Jest/E2E tests and locators for all changed labels, layout and behavior (FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007, FR-008, FR-009, FR-010, FR-011, AC-001, AC-002, AC-003, AC-004, AC-005, AC-006, AC-007)
- [x] T008 Capture and view spec 277 acceptance screenshots, refresh spec 276 screenshots, and record the spec 276 clarification pointer (FR-012, AC-001, AC-003, AC-004, AC-008)
- [x] T009 Run `lint:all`, focused tests and `npm run gate`, update checklist/spec status, then finish (FR-012, AC-008)
