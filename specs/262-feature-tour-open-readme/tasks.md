# Tasks: feature-tour-open-readme

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Write the pending-open marker after cache replacement and before `openFolder` on fresh and cached paths; add workspace-guarded marker consumption that opens `README.md` in `flow.editor` and fails soft (FR-001, FR-002)
- [x] T002 Add the narrow `workspaceContains:.flow-open-readme.json` activation event and register the marker consumer plus parent-based watcher in the feature-tour activator for already-open tour windows (FR-002, FR-003)

## Phase 2: Verification and artifacts

- [x] T003 Add and run focused Jest tests for marker write/consume/guard/fail-soft/watcher and activation-event narrowness (FR-001, FR-002, FR-003, FR-004, AC-002, AC-003)
- [x] T004 Run the real VS Code Electron journey on APPSERV Xvfb for cold README-active tour window, manual reopen and already-open re-invocation; view and track screenshots; run focused typecheck/ESLint/lints (FR-004, AC-001, AC-002, AC-003, AC-004)
- [x] T005 Write spec/plan/tasks/checklist, CHANGELOG and handoff; commit and push branch `feature-tour-open-readme` (FR-004, FR-005, AC-004)
- [x] T006 Finish lane: run full `npm run gate`, merge to `develop` and push; no publish or version bump (FR-005, AC-005)
