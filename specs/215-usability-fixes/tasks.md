# Tasks: usability-fixes

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Quick fixes

- [x] T001 Add page-margin settings, schema regeneration, webview application and Editor settings page (FR-001, FR-002, AC-001)
- [x] T002 Restrict Placeholder decoration to paragraph/heading textblocks and test card nodes (FR-006, AC-004)
- [x] T003 Remove Open download page from CLI card More menus and update tests (FR-007, AC-005)
- [x] T004 SEO: README rewrite, listing description/keywords/categories, docs-site metadata, release SEO checklist (FR-003, AC-002)

## Phase 2: Diagram viewer

- [x] T005 Extend viewer kinds, payloads, apply message, viewer flags and handler (FR-004, FR-005)
- [x] T006 Wire viewer action/double-click into text and linked diagram cards; add scrollable linked preview containers (FR-004, FR-008, AC-003)
- [x] T007 Rework viewer viewport for native scrollbars, drag pan, zoom/fit/minimap; add source pane, live preview, Cancel/Apply and Open editor; add Apply to note webview handler (FR-005, AC-003)
- [x] T008 Add Jest and Playwright coverage, screenshots and acceptance evidence (FR-004, FR-005, FR-008, AC-003)

## Phase 3: Verification

- [ ] T009 Run `flow-review` for shared/harness changes, then `npm run gate` (AC-001..AC-005)
- [ ] T010 Write handoff and feedback fragments, run `npm run feature:finish`
