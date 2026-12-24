# Tasks: link-integrity

**Input**: [spec.md](spec.md), [plan.md](plan.md)

> Implement only after the `wikilinks-core` branch merges into `develop`
> (owner decision, spec Clarifications). Branch from post-merge `develop`.

## Phase 1: Correlation core

- [x] T001 Implement the pure `MoveCorrelator` (delete/create events + window → move/delete/create/bulk decisions, burst cap) (FR-001)
- [x] T002 Correlator unit suite: pair by hash, unpaired delete, unpaired create, hash mismatch, burst cap, N-file folder move folding (FR-001, AC-001)

## Phase 2: Pipeline and apply matrix

- [x] T003 Wire the correlator into `FlowIndexService`: snapshot `(relPath, hash, headings)` before prune, windowed delete decision, create pairing before index (FR-001)
- [x] T004 Implement `LinkIntegrityPipeline`: consume moves from correlator + `onDidRenameFiles` + `document:renamed`, dedupe, build the existing plan, auto-apply gated by `linkGuardian.autoFixOnRename`, log + toast (FR-002)
- [x] T005 Apply matrix: atomic disk write for closed/clean files; buffer edit for dirty TextDocuments (rebuilt from current text, left dirty); webview seam delivery for Flow-editor buffers; skip+report on divergent double-dirty (FR-003)
- [x] T006 Integration tests: external `fs.rename` repair end-to-end; closed-file fix present on disk with no dirty doc left; dirty-buffer merge keeps user edits; re-apply is a no-op (FR-002, FR-003, AC-002, AC-003)

## Phase 3: Ambiguity and deletes

- [x] T007 Route unpaired deletes, multi-candidate hashes and rename-with-edit to the broken-links panel with fix candidates — no content edits (FR-004, AC-004)
- [x] T008 Deduped, folder-aware delete impact report replacing the per-file `onWillDeleteFiles` notification, gated by `linkGuardian.warnOnDelete`; external deletes included (FR-005, AC-005)
- [x] T009 Integration tests for the delete report (one per event, folder-aware) and external-delete coverage (FR-005)

## Phase 4: Heading coverage for external changes

- [x] T010 Diff stored DB headings against changed content in the watcher flush (before indexing), reusing the existing heuristics; auto-fix confident renames, report removals, gated by `linkGuardian.headingRenameRepair`; dedupe against the save-time listener (FR-006)
- [x] T011 Tests: externally edited heading repairs anchors; save-path repairs still work; no double repair (FR-006, AC-006)

## Phase 5: Visibility and guard migration

- [x] T012 Remove the rename/heading notification prompts; publish pipeline state via `flowStatusState` (shared Flow status bar) and phase logs to the shared channel; serialize in-memory applies through the `DocumentSync` queue (FR-002, FR-007, AC-007)
- [x] T013 Migrate existing guard tests (`renameEditPlan`, `headingRenameGuard`, `linkGuardian*`) to the pipeline contracts (FR-002, FR-003)

## Phase 6: Verification

- [ ] T014 E2E: driver performs external rename/move/delete on a fixture vault; assert disk backlink content, log rows, graph resolution (FR-002, FR-004, FR-005, AC-002, AC-004, AC-005)
- [ ] T015 Playwright: open-file permutations (dirty merge, webview-open delivery) (FR-003, FR-006, AC-003, AC-006)
- [ ] T016 `flow-review` (touches `src/shared/` message contracts if any webview delivery message is added), then `npm run gate` green plus matched E2E/Playwright runs (FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007)
