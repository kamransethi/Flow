# Tasks: feature-tour

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Reorganise `samples/feature-tour` into numbered chapter folders, numbered notes, per-chapter `media/` folders, clean `README.md`, `CREDITS.md`, real office documents and polished diagram/form/outline examples (FR-001, FR-002, FR-003, FR-004)
- [x] T002 Extend the external parser and `LinkedContentNode` for image-style diagram links and preserve `linkStyle` on save (FR-005)
- [x] T003 Add linked Mermaid and CLI diagram renderers, `.gv` extension alias, full-width CLI linked-card CSS and UTF-8 safe BPMN/DMN preview codec (FR-006)
- [x] T004 Add the `flow.openFeatureTour` command, activator, package contribution/title, VSIX allow rule and root README mention (FR-007)
- [x] T005 Update CLI/packaging architecture expectations and rewrite `40-feature-tour.spec.ts` for the new tree, real documents and `![]()` linked embeds (FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007)

## Phase 2: Verification

- [x] T006 Add/run focused Jest tests for parser, round-trip, linked Mermaid/CLI renderers, UTF-8 preview codec, feature tour command, activator order, packaging and command contributions (FR-005, FR-006, FR-007, FR-008, AC-004, AC-005, AC-006)
- [x] T007 Run the CLI `cli.test.ts`, the full `40-feature-tour.spec.ts` E2E and `npm run gate` (FR-008, AC-001, AC-002, AC-003, AC-004, AC-005, AC-006, AC-007)
