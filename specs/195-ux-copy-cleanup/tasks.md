# Tasks: ux-copy-cleanup

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Remove the OpenFlowKit canvas copied tag and repeated subtitle from the bridge, provider and bridge test (FR-001, AC-001)
- [x] T002 Remove presenter notes implementation copy, the overview Presenting badge and duplicate Exit hints from presentation and Office present chrome; update presentation tests (FR-002, AC-002)
- [x] T003 Remove Office static Read-only/search/info/status chrome, dead wiring, K alias and obsolete CSS; update Office Jest and Playwright tests (FR-003, AC-003)
- [x] T004 Derive PDF panel title, drop the Offline tag, and move find into a closable popover with focus return; update PDF Jest/Playwright tests and CSS (FR-004, AC-004)
- [x] T005 Remove static Saved and Local changes tags from Spreadsheet and Excalidraw panels (FR-005, AC-005)
- [x] T006 Remove the editor titlebar notifications bell and empty menu; update editor chrome test (FR-006, AC-006)
- [x] T007 Fix text-diagram split editor initial validity pill, format tab label and Apply to note action; update split-editor tests (FR-007, AC-007)
- [x] T008 Update Word/PPT acceptance rows, recapture Word/PPT screenshots and re-run acceptance verify; mark all tasks/checklist items and set spec Implemented (FR-008, AC-008)

## Phase 2: Verification

- [x] T009 Run focused Jest and Playwright specs, flow-review for the harness changes, `npm run gate` and `npm run feature:finish` (FR-008, AC-008)
