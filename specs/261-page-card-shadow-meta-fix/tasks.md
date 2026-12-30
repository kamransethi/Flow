# Tasks: page-card-shadow-meta-fix

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Restore one elevation shadow per page card, meta band inside page 1, flat break gaps and empty-page card styling (FR-001, FR-002, FR-003)
- [x] T002 Move page numbers to bottom-center footers only when the document has a `\newpage` token; remove top/gap labels; gate auto-pagination and markers for zero-token notes (FR-004, FR-005)
- [x] T003 Keep `\newpage` splitting/removal/export behaviour unchanged and update docs/CHANGELOG (FR-006, FR-007)

## Phase 2: Verification

- [x] T004 Update and run focused Jest layout/editor tests for zero-token single card, footer labels, empty pages and break removal (FR-004, FR-005, FR-006, AC-004)
- [x] T005 Update and run real Electron E2E geometry/style screenshots for multi-page and zero-`\newpage` notes; personally view both screenshots (FR-001, FR-002, FR-003, FR-004, FR-005, FR-007, AC-001, AC-002, AC-003)
- [x] T006 Run local build, affected lint/docs/specs checks and push the branch from MacBook; state ready for finish token (FR-007, AC-005)
- [x] T007 Run authoritative full gate on the merged tree, finish on serial token and verify `develop` push 0/0 (FR-007, AC-005)
