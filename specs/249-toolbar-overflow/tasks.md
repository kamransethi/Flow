# Tasks: toolbar-overflow

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Shared primitive and title contract

- [x] T001 Adopt ADR 0042, scaffold spec 249, extract shared ranked planner and add pure tiered planner with ladder/tier/unit/hysteresis/floor tests (FR-004; AC-004)
- [x] T002 Add shared `fileNameRestatesTitle` and title shrink contract; drop restating filenames; page input floor and atomic page/zoom units; remove Office duplicate Fit (FR-001, FR-002, FR-003; AC-001, AC-002, AC-003)
- [x] T003 Add shared measured-overflow controller with probe, ResizeObserver/rAF, re-measure triggers, one `⋯` menu with grouped folded/aux sections, focus preservation and aria (FR-005, FR-006, FR-008; AC-005, AC-006, AC-008)
- [x] T004 Wire PanelShell React + DOM twins to the shared items/controller and shared CSS; keep legacy slot callers and parity (FR-007; AC-007)

## Phase 2: Surface conversions and enforcement

- [x] T005 Convert PDF, DOCX/PPTX Office, XLSX Flow header, HTML outline, graph header, diagram viewer and CLI-diagram viewer with tiered items; remove PDF wrap patch (FR-009, FR-010; AC-009, AC-010)
- [x] T006 Convert BPMN/DMN/Form modeler headers, Excalidraw Flow header and OFK Flow header; record modeler secondary-wrap exception (FR-009, FR-010, FR-012; AC-009, AC-010, AC-012)
- [x] T007 Add architecture test for declared items and banned surface header breakpoint patches (FR-011; AC-011)
- [x] T008 Add Playwright 7-width geometry matrix and @smoke subset; live 480px vendor verdict checks recorded in evidence (FR-009, FR-012; AC-009, AC-012)
- [x] T009 Update existing suites intentionally affected (dropped duplicate filename, Office Fit removal, menu item wrappers) and keep ribbon/PanelShell/surface suites green (FR-013; AC-013)
- [x] T010 Run full gate, record evidence, update CHANGELOG and handoff/cost/review artifacts (FR-013, FR-014, FR-015; AC-013, AC-014, AC-015)
- [x] T011 Fold Kamran-approved amendment: planner order labels → fold decorative/secondary → compact essential → fold standard → fold essential last resort with tests, explicit non-duplicate filename truncate/drop test, remaining Wave 2/3 lists, PDF/DOCX/PPTX long-path screenshots at 320/480/720/1280, RC rebuild implication, rerun focused tests + geometry + lint:all (FR-001, FR-004, FR-008, FR-009, FR-012, FR-013, FR-014; AC-001, AC-004, AC-008, AC-009, AC-012, AC-013, AC-014)

## Phase 3: Flow-review

- [x] T012 Run flow-review on `origin/develop...465e55d` with one bounded fresh reviewer; record severity findings in `review.md`; fix every High/Medium with tests, refresh acceptance, rerun focused tests + geometry matrix + `lint:all`, then full gate (FR-001, FR-004, FR-006, FR-007, FR-008, FR-009, FR-011, FR-012, FR-013, FR-014; AC-001, AC-004, AC-006, AC-007, AC-008, AC-009, AC-011, AC-012, AC-013, AC-014)
