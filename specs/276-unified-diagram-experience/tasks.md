# Tasks: unified-diagram-experience

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Registry v2 and generator

- [x] T001 Extend `src/shared/diagramFormats.json` to schema v2 (engine, CLI descriptor with install page and hint, interaction including `external`, embed rules, `fileEditor`/`viewer` per interaction, save, export, agent, icon, accent, aliases); migrate existing rows; add the OFK canvas `.openflow.json` row; consolidate `drawing`/`excalidraw`; add the draw.io external-only `.drawio.svg` row with no CLI descriptor or Flow export path (FR-001, FR-003, FR-004)
- [x] T002 Extend `scripts/generate-diagram-registry.js` validation and outputs: alias uniqueness, generic TipTap node, generic `flow.diagram` custom editor contribution and associations, CLI descriptors, agent capability, card metadata, docs table; add the legacy-symbol and per-format-router-branch source scan to `lint:diagram-registry` (FR-002, FR-004)
- [x] T003 Remove hard-coded per-format lists and unions (`DiagramViewerKind`, `EDITABLE_KINDS`, `KINDS`, `diagramFileEditorFormats()`, per-format custom editor view types) and derive them from the generated registry (FR-002, FR-003)
- [x] T004 Define and implement the shared adapter contract for bundled/side-bundle engines (preview render, host-twin static SVG, optional mount, theme, dispose) with unit tests (FR-005)
- [x] T005 Add generator tests for a PlantUML CLI row (no adapter code), a Vega-Lite side-bundle row plus adapter, and collision validation (FR-001, FR-003, FR-004, AC-002)

## Phase 2: Card cues and open routing

- [ ] T006 Add registry-driven card header cues: inline chip with fence tooltip, external filename chip, legacy canvas cue and Move to file, card `aria-label`, and workbench/editor tab header cues (FR-006, FR-007, AC-005)
- [ ] T007 Implement the registry-driven open router for double-click and Open editor by `interaction` (`canvas`, `text`, `modeler`, `external`), route draw.io through the external-app handler, remove per-format routing branches, and add a table-driven router test over every registry row (FR-008, AC-006, AC-007)
- [ ] T008 Enforce canvas external-only for new inserts; keep legacy inline canvas read-only with Move to file; route draw.io `.drawio.svg` to the Draw.io Integration extension (FR-009, FR-010, AC-006, AC-007)
- [ ] T009 Add the shared top bar Save, dirty indicator, Cmd/Ctrl+S and close guard to the Excalidraw and OFK canvas editors (FR-010, FR-017, AC-006)

## Phase 3: Shared text-diagram workbench

- [ ] T010 Build the shared text-diagram workbench (preview pan/zoom/minimap, resizable source pane, live preview, problems, save bar), port the existing viewer's pan/zoom/minimap tests before deleting the old shell, and route text diagrams to it in split mode (FR-012, AC-001, AC-009)
- [ ] T011 Extend host fence apply to Mermaid, OFK text, D2, DOT, Vega-Lite and PlantUML with conflict stop, note dirty, one-step Undo and opener/alias preservation, independent of the note webview (FR-013, FR-017, AC-001, AC-010)
- [ ] T012 Implement host direct write for linked text files with revision conflict, dirty/saved indicator, Cmd/Ctrl+S and close guard; remove second-tab editing (FR-014, FR-017, AC-009)
- [ ] T013 Add Open source in VS Code beside action with live sync for external files and inline fences (FR-015, AC-009, AC-011)
- [ ] T014 Registry-driven missing-CLI UI (CLI name, install page, hint, Check again) and line diagnostics with source editable (FR-016, AC-012)

## Phase 4: Export, agent, accessibility and compatibility

- [ ] T015 Drive export/print and `flow_validate_diagram`, `flow_get_diagram`, `flow_diagram_syntax` from registry capability flags (FR-018, AC-013)
- [ ] T016 Migrate existing editor associations and commands to the generic view type; keep `flow.cliDiagram` and `flow.ofk` registered as aliases delegating to the generic provider; verify existing samples and `.mmd`, `.ofk`, `.d2`, `.dot`, `.gv` files open, edit and save (FR-019, AC-014)
- [ ] T017 Verify BPMN, DMN and Form modelers keep full-screen open and Apply to note per spec 275 (FR-011, AC-008)
- [ ] T018 Add accessibility: visible focus, keyboard navigation across preview, source pane, save bar and close guard, Escape cancel, and `aria-live` announcements for dirty/saved, conflict and error states (FR-020, AC-015)

## Phase 5: Verification

- [ ] T019 Write or upgrade Jest tests for registry generation, legacy-symbol source scan, open router, adapter contract, card cues, host fence apply (including alias preservation and AC-001 apply/undo assertion) and host file write (FR-001, FR-002, FR-004, FR-013, FR-014, FR-018, FR-020, AC-001, AC-002, AC-003, AC-004, AC-010, AC-013, AC-015)
- [ ] T020 Write or upgrade Playwright and real VS Code E2E journeys with screenshots for AC-001, AC-005, AC-006, AC-009 and the keyboard/a11y journey AC-015, using deterministic waits, then run `npm run gate` (FR-006, FR-012, FR-017, FR-020, AC-001, AC-005, AC-006, AC-009, AC-015)
