# Tasks: ofk-apply-to-note-fix

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Track slash-created canvas origin (`ofkLinkedCanvasSessions`) and write linked canvas JSON back to its diagram file in `applyCanvasToNote`, with `saveCanvas`/workbench save and fence path unchanged (FR-002, FR-003, AC-002)
- [x] T002 Open `/canvas` beside the note so the embed reply arrives and the note/diagram origin is registered on create (FR-001, AC-001)
- [x] T003 Flush the canvas debounce before Apply, clear canvas dirty state, set initial `data-theme`, and style Apply to note with the shared Flow primary-action pattern (font, blue/white colours, Phosphor check icon, hover, secondary Export) (FR-002, FR-004, AC-001, AC-003)
- [x] T004 Add Jest tests for linked write-back, missing text, provider save, create-session registration, bridge markup/style/flush and unchanged fence behavior (FR-005, AC-002, AC-003)
- [x] T005 Add real VS Code E2E tests for the `/canvas` slash -> save -> shape -> Apply journey and light/dark narrow/wide button style + evidence capture; view all screenshots (FR-005, AC-001, AC-003)

## Phase 2: Verification

- [x] T006 Run focused Jest and E2E checks, update CHANGELOG/docs/escaped-defects and spec artifacts; run flow-review and record `review.md` (FR-006, AC-004)
- [x] T007 Run `npm run gate` and docs lints on the branch, record evidence/handoff/cost, commit and push `ofk-apply-to-note-fix` without merging to `develop` or publishing (FR-006, AC-004)
