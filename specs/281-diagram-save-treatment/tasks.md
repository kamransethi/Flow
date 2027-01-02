# Tasks: diagram-save-treatment

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Shared save helpers and modelers

- [x] T001 Add shared save status/shortcut primitives and extract the TextDocument replace/save helper (FR-001)
- [x] T002 Add modeler dirty tracking, file Save action + Saved/Unsaved tag, block dirty tag and Cmd/Ctrl+S for Save/Apply (FR-002, FR-004)
- [x] T003 Add typed `MODELER_DOCUMENT_SAVE`/`_RESULT` messages and host file-save handler reusing the TextDocument helper (FR-003)

## Phase 2: Other diagram/drawing surfaces

- [x] T004 Align Excalidraw with shared shortcut/status helpers, block Cmd/Ctrl+S and file save failure reporting (FR-005)
- [x] T005 Align OpenFlowKit canvas status pill, Saving state, save failure result and host ok/error reporting (FR-006)
- [x] T006 Reuse shared shortcut/status helpers in the text-diagram workbench without changing its save/conflict/guard behavior (FR-007)

## Phase 3: Verification and evidence

- [x] T007 Add/update Jest, Playwright and E2E tests for all changed surfaces and save states (FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007, AC-001, AC-002, AC-003, AC-004)
- [x] T008 Capture and view spec 281 frame screenshots, complete and verify the acceptance checklist, and re-verify affected existing checklists (FR-008, AC-001, AC-005)
- [ ] T009 Run `npm run lint:all`, `flow-reviewer`, focused checks and `npm run gate`, update spec status and finish (FR-008, AC-005)
