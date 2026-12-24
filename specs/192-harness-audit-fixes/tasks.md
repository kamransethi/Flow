# Tasks: Harness audit fixes and owner guide

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Reproduce and fix

- [x] T001 Add the concurrent-cost-row regression test and change `finishFeature` to merge first, then record cost and delete branch notes on the base checkout (FR-001, AC-001)
- [x] T002 Add duplicate-number and fenced-Understanding fixtures; implement uniqueness and use fence-stripped text in `lint-specs` (FR-002, AC-002)
- [x] T003 Add the `HARNESS.md` lint fixture; include `harness/HARNESS.md` in `lint-docs` and replace stale handoff skill wording (FR-003, AC-003)
- [x] T004 Renumber the old 189 `bpmn-context-menu` folder to `specs/191-bpmn-context-menu` and update its acceptance manifest, checklist and evidence paths (FR-004, AC-004)
- [x] T005 Update `harness/HARNESS.md`, link it from `harness/README.md`, align the finish-order docs, and run focused checks, review, lint and gate (FR-005, AC-005)
- [x] T006 Guard post-merge state-recording failures with a clear recovery message, cover the no-base-checkout cost/notes result and failure path, and align remaining finish-order wording (FR-001, FR-005)
