# Tasks: bpmn-editor-features

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Toolbar, alignment, spacing and resize

- [x] T001 Add the Flow BPMN toolbar row beneath the panel header with responsive wrapping, tooltips, focus rings, popover focus return and selection/command-stack state sync (FR-001, FR-013, AC-001, AC-013)
- [x] T002 Wire align left/center/right/top/middle/bottom, distribute horizontal/vertical and Move to origin to bpmn-js services/editor actions with rule-driven disabled reasons and one undo step (FR-002, FR-003, FR-005, AC-002, AC-003, AC-005)
- [x] T003 Implement the pure equal-spacing helper (outer shapes fixed, equal edge gaps, grid rounding when snapping is on) and wire Space evenly horizontal/vertical buttons with eligibility reasons and single-command undo (FR-004, AC-004)
- [x] T004 Add the Flow bpmn-js resize module and register it on the Modeler: tasks/call activities/sub-processes resizable with 100 x 80 minimum, events resizable with 36 x 36 minimum and square lock, stock resize behavior preserved, grid snapping respected (FR-006, AC-006)
- [x] T005 Add the Size popover with Width/Height fields, min/square validation, one-command Apply and live sync after canvas resize, undo/redo and external import (FR-007, AC-007)

## Phase 2: Color, links and canvas controls

- [x] T006 Add the curated palette popover and Default reset, color/connection/label application, mixed-selection state, DI persistence, theme-safe dark CSS and existing-color handling (FR-008, AC-008)
- [x] T007 Add the Flow link moddle descriptor and read/write/validation helpers, Link popover with Save/Open/Remove/empty removal and preservation of existing documentation and extension elements (FR-009, AC-009)
- [x] T008 Add editor-only accessible link badge overlays and route panel/custom-editor opening through existing external/file link navigation with missing-file and unsafe-scheme handling; keep BPMN link events distinct (FR-010, AC-010)
- [x] T009 Add Undo/Redo with live state, Zoom out/readout/Zoom in/Fit, grid snapping toggle with Ctrl/Cmd bypass hint, and Search entry opening the existing bpmn-js search pad (FR-011, AC-011)
- [x] T010 Preserve bpmn-js palette, context pad, replace menu, search pad, space tool, stock resizing and link events; style bpmn-js widgets, overlays and direct editing in light/dark themes and keep toolbar/badges out of previews (FR-012, AC-012)

## Phase 3: Sync, tests and proof

- [x] T011 Verify file/block document sync, external-import resync, InlineError handling and static light preview exports across all new edits (FR-014, AC-014)
- [x] T012 Extend Jest webview/host/pure tests and add the real-browser BPMN panel harness/Playwright spec covering all five frames, refresh acceptance screenshots and run `npm run acceptance:verify -- specs/188-bpmn-editor-features/acceptance/bpmn-editor-features.md`, then `npm run gate` (FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007, FR-008, FR-009, FR-010, FR-011, FR-012, FR-013, FR-014, AC-001, AC-002, AC-003, AC-004, AC-005, AC-006, AC-007, AC-008, AC-009, AC-010, AC-011, AC-012, AC-013, AC-014)
