# Tasks: tour-viewers

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Tour delivery (FR-001..FR-006)

- [x] T001 Rework `src/features/featureTour.ts` into fresh download from the public `main` archive, safe extraction, staged cache replacement, long-running operation and last-download fallback with Retry/repo link (FR-001, FR-002, FR-003)
- [x] T002 Add `app.featureTour` directly above `app.about` in the editor command metadata, register the command in `appCommands`, add typed `OPEN_FEATURE_TOUR` message and the editor UI handler (FR-004)
- [x] T003 Remove `samples/feature-tour` allow rule and references; add sibling-repo test resolver with `FLOW_FEATURE_TOUR_ROOT` override and update CLI/E2E/packaging tests (FR-005)
- [x] T004 Update the public repo README and tour notes to the download flow and link rules, commit and push to `main` (FR-006)
- [x] T005 Rewrite `featureTour.test.ts` and add menu/message tests (FR-001, FR-002, FR-003, FR-004, FR-005, AC-001, AC-002, AC-003, AC-004, AC-005, AC-006)

## Phase 2: Strict link rules (FR-007..FR-009)

- [x] T006 Gate the external parser so `[]()` always stays a link and only standalone `![]()` becomes linked content; degrade unsupported `![]()` to a link while keeping save fidelity (FR-007, FR-008, FR-009)
- [x] T007 Enable spreadsheet image-syntax previews and add linked renderers for `.docx`, `.pptx`, `.pdf`, `.html/.htm`, `.openflow.json` (FR-008)
- [x] T008 Update parser and round-trip tests for the strict rules (FR-007, FR-008, FR-009, AC-007, AC-008, AC-009)

## Phase 3: Shared viewer UI (FR-010..FR-013)

- [ ] T009 Extend `PanelShell`/`createPanelShell` with shared standard viewer actions and a shared GitHub URL resolver (remote + downloaded tour mapping) (FR-010, FR-011)
- [ ] T010 Mount real viewer cores inline for Office, PDF, HTML, spreadsheets, `.openflow.json` and existing diagram renderers; keep heavy engines in lazy side bundles (FR-012)
- [ ] T011 Add the shared resizable source/preview split for Mermaid, D2, Graphviz and OFK (FR-013)
- [ ] T012 Add Playwright/unit coverage for header actions, inline viewers and split editor (FR-010, FR-011, FR-012, FR-013, AC-010, AC-011, AC-012, AC-013)

## Phase 4: Presentation alignment (FR-014, FR-015)

- [ ] T013 Extract the shared presentation stage and use it in Markdown presentation, PPTX Present mode and HTML outline/HTML inline slides (FR-014, FR-015)
- [ ] T014 Add Playwright coverage for the shared presentation stage and HTML inline slides (FR-014, FR-015, AC-014, AC-015)

## Phase 5: Verification

- [ ] T015 Complete mockup/acceptance evidence, `flow-review` record, run focused checks and `npm run gate` (FR-016, AC-016)
- [ ] T016 Write handoff and feedback fragments, run `npm run feature:finish` (FR-016)
