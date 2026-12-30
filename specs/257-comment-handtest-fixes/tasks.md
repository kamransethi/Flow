# Tasks: comment-handtest-fixes

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Reproduction and item 1 — Page-view block card

- [x] T001 Reproduce white full-width block comment in Page view with a failing browser check/screenshot before the fix (FR-001, AC-001)
- [x] T002 Add inner card wrapper and CSS so the block comment stays yellow, dashed-amber and inside page lines in Page view on/off and narrow/wide light/dark (FR-001, AC-001, AC-005)
- [x] T003 Audit other Page-view card-like blocks and record residuals without changing them (FR-007, AC-005)

## Phase 2: Items 2-4 — slash inline, typed pill, edit Delete

- [x] T004 Route slash comment ranges inside text blocks to inline insertion at the trigger; keep slash-alone block form, selection/no-range block form, rejections and cancel semantics (FR-002, AC-002)
- [x] T005 Add typed `%% ... %%` InputRule with exact raw content, exclusions, authorless handling, pipe escaping, undo and paste investigation/tests (FR-003, AC-003)
- [x] T006 Add far-left red Delete to the edit composer via DialogSystem destructive option with one undoable node-only transaction; keep insert composer free of Delete (FR-004, AC-004)

## Phase 3: Evidence, harness and verification

- [x] T007 Extend Playwright review-comments with Page-view computed style/geometry, slash-in-paragraph, typed pill, edit Delete and capture screenshots (FR-005, AC-001, AC-002, AC-003, AC-004)
- [x] T008 Capture and view harness light/dark/narrow/wide/off screenshots and real VS Code Electron screenshots under APPSERV Xvfb (FR-006, AC-001, AC-006)
- [x] T009 Create spec/plan/tasks/checklist/review/cost artifacts, escaped-defect entries, CHANGELOG and user docs; run flow-review before gate (FR-008, AC-006)
- [x] T010 Run focused tests, full `npm run gate` in the worktree, record evidence and handoff, push branch without merge/publish (FR-008, AC-006)
