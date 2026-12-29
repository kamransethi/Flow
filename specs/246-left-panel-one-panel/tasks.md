# Tasks: left-panel-one-panel

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Shell, order, badge, migration (slice 1)

- [x] T001 Add `HomeLeftPanel` snapshot types and `buildLeftPanelModel` with fixed section order, header overflow, create, collapsed health and empty-section data (FR-001, FR-002, FR-003, FR-008, FR-009; AC-001, AC-002, AC-003, AC-008, AC-009)
- [x] T002 Rewrite `FlowHomeApp`/`LeftPanel` as one scrolling column with no tabs; delete Skills/Setup tabs, MiniGraph, old Note/Workspace/Footer components and models (FR-001, FR-002, FR-006, FR-007; AC-001, AC-002, AC-006, AC-007)
- [x] T003 Add needs-attention builder (share decision/offline, index/setup blocker, broken/ambiguous open-note links; no orphans/placeholders) and max 3 + View all UI (FR-004; AC-004)
- [x] T004 Replace badge with interrupt-only count (decision, failed share, index error) and update controller/hidden badge path (FR-011; AC-011)
- [x] T005 Migrate `flowHome.tab` to `flowHome.section`, map legacy `.focus` aliases and `flow.home.open` tab names to section focus (FR-015; AC-015)
- [x] T006 Reuse 237 Share strip/card in the column and make strip click scroll to share (FR-005; AC-005)
- [x] T007 Add New note / From template host commands and template discovery (max two) (FR-008; AC-008)

## Phase 2: States, health, first-run (slice 2)

- [x] T008 Add designed states (no folder, empty folder, restricted, outside, indexing, index error) with one calm line and <=1 action; keep no-Git/no-remote/offline in Share card copy (FR-012; AC-012)
- [x] T009 Render Get started above Continue and self-delete when done/dismissed (FR-010; AC-010)
- [x] T010 Cover states/health/first-run in Jest and Playwright (FR-009, FR-010, FR-012; AC-009, AC-010, AC-012)

## Phase 3: Launch hygiene, ADR, docs, evidence (slice 3)

- [x] T011 Decouple flags: `flow.home.enabled` gates panel only, Skills Library commands ungated, settings schema regenerated (FR-013; AC-013)
- [x] T012 Drop the flag properly (owner decision 2026-12-29): remove view/palette `when` gates and every code read of `flow.home.enabled`, deprecate the setting, remove Beta labelling, update ADR 0017/docs/CHANGELOG/tests and the RC hand-test pack to panel-visible-by-default (FR-013; AC-013)
- [x] T012 Make watchers/listeners/poll lazy on first view resolve; keep `retainContextWhenHidden` false; prove with test and hidden badge-only path (FR-014; AC-014)
- [x] T013 Rewrite ADR 0017 Flow Home section and docs Flow Home page; update claims in tests (FR-016; AC-016)
- [x] T014 Run focused Jest, Playwright home-panel + keyboard + visual snapshot write, lint:css/message-contracts/typecheck; record evidence screenshots (FR-016; AC-016)
- [x] T015 Update E2E 36-flow-home spec for one column, interrupt badge and alias focus (FR-001, FR-015; AC-001, AC-015)
- [x] T016 Run full `npm run gate` and finish via `npm run feature:finish` (finish-token holder) (FR-016; AC-016)
