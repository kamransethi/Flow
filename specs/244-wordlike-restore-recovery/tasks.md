# Tasks: wordlike-restore-recovery

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Host logic and pure models

- [x] T001 Add pure recovery plans/classifier and safety/undo copy in `gitRecovery.ts`, extend `gitShareState.ts` with recovery/snapshot memory and detached parsing (FR-003, FR-004)
- [x] T002 Add `gitRestoreService.ts`: restore past version as a new working change, safety snapshot and undo, safe/unsafe undo-last-share with reverting change (FR-001, FR-002)
- [x] T003 Wire recovery capture and actions into `gitShareService.ts`/`gitSyncService.ts`, remove terminal/Git instructions from user-facing failure copy (FR-003, FR-004)
- [x] T004 Extend `HomeShareModel`, payloads and host actions for undo-last-share and recovery actions (FR-002, FR-003)

## Phase 2: UI and wiring

- [x] T005 Add "Restore this version" to the Properties History list, wire the typed restore message and host handler (FR-001)
- [x] T006 Add Undo last share (safe/unsafe explanation + restore path) and the recovery card with recommended/escape buttons to ShareCard (FR-002, FR-003)
- [x] T007 Add recovery copy guard test proving no terminal/Git text in user-facing restore/undo/recovery copy (FR-004)

## Phase 3: Verification

- [x] T008 Write/upgrade focused tests for restore/undo, recovery classifications, real-git recovery and UI, run them with lint and build; record results and handoff (FR-001, FR-002, FR-003, FR-004, AC-001, AC-002, AC-003, AC-004)
- [x] T009 Flow-review, fix High/Medium findings, re-review, run full gate and finish (FR-001, FR-002, FR-003, FR-004, spec 244)
