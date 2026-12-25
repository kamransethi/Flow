# Tasks: docs-copy-cleanup

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Install the `stop-slop` skill globally under `~/.config/opencode/skills/stop-slop` (FR-001, AC-001)
- [x] T002 Rewrite the landing page, docs home, component notes, footer and guide intros with the stop-slop rules (FR-002, AC-002)

## Phase 2: Verification

- [x] T003 Confirm the installed skill files, run `npm run docs:build`, `npm run lint:docs`, `npm run lint:specs`, inspect the rebuilt preview and run the gate (FR-001, FR-002, AC-001, AC-002)
