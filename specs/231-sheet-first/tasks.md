# Tasks: sheet-first

**Input**: [spec.md](spec.md), [plan.md](plan.md)
**Status**: Implemented 2026-12-28 - tasks complete; evidence in [verification.md](verification.md).

## Phase 1: Engine typing and provenance

- [x] T001 Add raw + typed property fields (`kind`, typed value, raw text) and a per-document frontmatter parse marker to the graph index/schema while keeping the legacy string property map readable (FR-001, AC-001)
- [x] T002 Bump `GRAPH_SCHEMA_VERSION` and implement the full-reparse backfill, legacy-string marker and unparseable-frontmatter marker; add migration/unparseable tests (FR-002, AC-002)
- [x] T003 Add typed query helpers for numeric, date, boolean and string sort/filter with deterministic array/object handling; prove no substring false positives (FR-003, AC-003)
- [x] T004 Add `links.property_key` + property-key index and index frontmatter single/array/multi-line wikilinks with their key; add provenance query tests for owner/assignee/decision_owner/reviewers/watchers/blocked_by vs body links (FR-004, AC-004)
- [x] T005 Round-trip typed properties and `property_key` through SQL and graph JSON and prove legacy readers still read the old string map (FR-005, AC-005)
- [x] T006 Record the storage/provenance/ephemeral-sheet decision in the next free ADR and update the ADR catalog (FR-001, AC-001)
- [x] T007 Run focused graph/indexer/query tests and the gate for slice 1 (FR-001, FR-002, FR-003, FR-004, FR-005, AC-001, AC-002, AC-003, AC-004, AC-005)

## Phase 2: Sheet generation and presets

- [x] T008 Add the sheet identity setting and git-name helper path approved by decision gate D5 (FR-008, AC-008)
- [x] T009 Add typed sheet snapshot payloads/messages (`sheetReady`, `sheetSnapshot`) and the host handler that builds a compact 10k-row snapshot from the graph index with mtimes (FR-006, AC-006)
- [x] T010 Add the Flow Sheets webview entry and HTML shell using the shared Flow theme, status bar, chrome bridge, build entry and surface classification (FR-006, FR-017, AC-006, AC-017)
- [x] T011 Build the ephemeral IronCalc `0.9.1` model from the snapshot: rows=notes, typed cells, default + discovered columns, frozen header/Title, widths and formula-rule conditional formatting (FR-006, FR-009, AC-006, AC-009)
- [x] T012 Add the thin six-preset bar (Team default, active state) with pure filter functions that regenerate the view and never post a write (FR-007, AC-007)
- [x] T013 Apply the D5 identity matching rule in the panel: exact owner/assignee match, reviewer non-match, unresolved opens Team and Mine explains; git commit author never affects ownership (FR-008, AC-008)
- [x] T014 Map Title-cell selection to its note path and send the open-note message; keep Title read-only per D4 and prove no rename/write occurs (FR-010, AC-010)
- [x] T015 Add Playwright tests for real `@ironcalc/workbook` rendering, 10k load/generation timing, preset regeneration, conditional formatting, freeze panes and light/dark visuals (FR-006, FR-009, AC-006, AC-009)
- [x] T016 Run focused webview/handler/Playwright checks and the gate for slice 2 (FR-006, FR-007, FR-008, FR-009, FR-010, AC-006, AC-007, AC-008, AC-009, AC-010)

## Phase 3: Mapped-cell writeback

- [x] T017 Enforce the data-loss contract in the panel: only mapped columns editable, derived/formula columns read-only, row delete disabled, and add the labelled snapshot export that leaves notes untouched (FR-011, AC-011)
- [x] T018 Add the surgical typed mapped-property writer over `editFrontmatterField` + `updateNoteContent`, preserving comments/order/EOL/BOM and producing a one-line typed Git diff (FR-012, AC-012)
- [x] T019 Add the accessible Flow overlay editor/dropdown for mapped cells (per approved D1) with kind/option validation, invalid revert to index value and plain-word reason (FR-013, AC-013)
- [x] T020 Pass expected mtime from the snapshot through the host write and stop a changed note with no bytes written, preserving the external edit and reporting a conflict (FR-014, AC-014)
- [x] T021 Add the in-memory undo stack and panel undo action that restores exact previous bytes through the guarded writer and leaves no diff when back at snapshot (FR-015, AC-015)
- [x] T022 Add the host bulk apply result, plain-language summary, index refresh after writes and conflict/invalid counts (FR-016, AC-016)
- [x] T023 Add temp-git real-diff proof, invalid/conflict/undo/bulk tests and run focused checks plus the gate for slice 3 (FR-012, FR-013, FR-014, FR-015, FR-016, AC-012, AC-013, AC-014, AC-015, AC-016)

## Phase 4: Polish and verification

- [x] T024 Complete the accessibility pass: keyboard reachability and focus return for presets/overlay, accessible names, non-colour cues for every status view, and record the accessibility checklist (FR-009, FR-017, AC-009, AC-017)
- [x] T025 Verify narrow split-editor layout, light/dark theme tokens, shared Flow status bar/chrome and all covered-webview surface checks (FR-017, AC-017)
- [x] T026 Write plain-word in-panel help for ephemeral sheets/read-only derived cells/labelled snapshot export, finish the ADR/docs updates, rerun affected tests and run the full gate before marking the spec done (FR-011, FR-017, AC-011, AC-017)
