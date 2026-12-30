# Tasks: page-newpage-flat-fix

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Shared `\newpage` token test; layout/decorations key on it; `---` back to ordinary divider; token round-trips (FR-001, FR-002, FR-003)
- [x] T002 Flat page CSS: no shadows/panels/radius on pages, breaks, empty pages (FR-005)
- [x] T003 Backspace/Delete break removal with Undo restore (FR-006)
- [x] T004 Export splits at token, rules stay rules, PDF break CSS always (FR-004, AC-003)
- [x] T005 Docs teach `\newpage` (FR-007, AC-005)

## Phase 2: Verification

- [x] T006 Focused Jest: pageView, pageViewExport, round-trip fixture (FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, AC-001, AC-002, AC-003, AC-004)
- [x] T007 Viewed Electron screenshot: flat multi-page `\newpage` doc, `---` inside page (FR-001, FR-002, FR-005, AC-001)
- [x] T008 Full gate on merged tree, serial finish, push verify 0/0 (FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007, AC-006)
