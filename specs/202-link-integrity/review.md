# Review — spec 202

## spec-202-p1 — Correlation core

- **Scope**: `src/features/flow/linkGuardian/moveCorrelator.ts` (new) and `src/__tests__/features/flow/linkGuardian/moveCorrelator.test.ts` (new); tasks T001–T002.
- **Reviewer**: phase self-check; `flow-review` trigger not applicable (no `src/shared/`, `harness/`, `.opencode/agents/` or security/trust-boundary change).
- **Inspected**: `MoveCorrelator` state machine (event buffering, window expiry, unique hash pairing, folder-prefix folding, burst cap/latch), spec FR-001 and AC-001, plan contract.

**Checked, no issue**: no vscode imports; matching is unique 1:1 so multi-candidate hashes fall through unpaired; pairs wait until the earliest member's window closes and require both events inside the window; folder folding requires a non-root prefix, a real location change and identical relative paths on both sides (mixed batches stay individual moves); burst over the cap clears pending state, emits one `bulk` and absorbs events until quiet; Windows and POSIX separators handled.

**Focused evidence**: `npx jest src/__tests__/features/flow/linkGuardian/moveCorrelator.test.ts` (11 passed); `npx eslint` on both files clean. `npm run gate` runs at phase finish.

**Residual risk**: window/burst defaults are constants as planned; integration wiring is Phase 2 (T003).

## spec-202-p2 — Pipeline and apply matrix

- **Scope**: tasks T003–T006. Base SHA `a5d771f`; changed files: `src/features/flow/linkGuardian/moveCorrelationHost.ts` (new), `src/features/flow/linkGuardian/linkIntegrityPipeline.ts` (new), `src/editor/flowDocumentHosts.ts` (new), `src/features/flow/flowIndexService.ts`, `src/features/flow/linkGuardian/renameGuard.ts`, `src/features/flow/flowInit.ts`, `src/features/activation/flow.ts`, `src/editor/MarkdownEditorProvider.ts`, `src/__tests__/features/flow/linkGuardian/linkIntegrityPipeline.integration.test.ts` (new), `src/__tests__/features/flow/flowIndexService.test.ts`, `specs/202-link-integrity/spec.md`, `specs/202-link-integrity/tasks.md`, `harness/checks/baselines/architecture-baseline.json`, `harness/state/HARNESS-FEEDBACK.md`. <!-- lint-docs-ignore -->
- **Reviewer**: one bounded fresh `flow-review` subagent (read-only, no nested fan-out), triggered by the `harness/` baseline edit. Reviewed working tree diff against `a5d771f`, spec 202, plan, tasks.
- **Inspected**: correlator seat (`MoveCorrelator` wired through `MoveCorrelationHost`), pipeline dedupe/plan/apply matrix, Flow-editor host seam, `FlowIndexService` folder migration and guard prefixes, `renameGuard`/`flowInit`/activation callers, integration tests.

**Round 1 findings and resolutions**:
- **High** — folder moves migrated/rewrote every doc under the old prefix even when some docs stayed behind (partial folder moves folded by `MoveCorrelator`). Fixed: folder decisions now narrow-match actual paired delete/create keys; treated as a folder move only when the old folder is gone and every indexed markdown doc under the prefix was matched, otherwise degraded to individual file moves.
- **High** — folder decision absorbed unrelated pending deletes/creates under old/new prefixes, dropping unrelated creates without indexing. Fixed: narrow matching keeps unrelated events pending for their own `delete`/`create` decisions.
- **Medium** — `seen` grew unbounded and skipped/failed moves were ignored forever. Fixed: bounded to 5000 entries and failed/skipped moves release their key for retry.
- **Medium** — dirty-buffer apply used plan-time text without detecting edits typed after planning. Fixed: plan-read text is recorded and a changed buffer is skipped with `buffer changed during repair` (`skipped-stale`, retryable) instead of overwriting.
- **Medium** — bulk mode flipped only after awaits and could drop events/waiters arriving during indexing. Fixed: pending deletes/creates/waiters detach synchronously, bulk mode flips before awaits, waiters resolve after indexing.
- **Medium** — folder moves guarded only the folder path, letting nested watcher shadow events enter correlation. Fixed: folder prefix guards added for directory moves; `isGuarded` checks prefixes.
- **Low** — case-only rename left old-case row. Fixed: case-only rename goes through the pipeline move path; exact same-path delete+recreate re-indexes in place.
- **Low** — external single-file moves lost frontmatter properties / KG source label. Fixed: `migrateMove` indexes with `isKgActive` and emits the matching `graph:reindexed` source.
- **Low** — test gaps (folder moves, auto-fix off, stale dirty buffer). Fixed: added integration tests for partial/full folder moves, auto-fix off gating, stale dirty buffer, and webview/divergent cases.
- Also fixed an untitled-document crash in `MarkdownEditorProvider` host registration found by the full Jest run (`inMemoryFiles.test.ts`).

**Re-review**: confirmed findings 1 and 2 resolved; no critical/high findings remained. Flagged one medium data-loss concern — the moved file's own-link edit did not record its planned text so a dirty moved buffer could be overwritten. Fixed: `movedFileContent` now goes through `readPlannedText` (recorded in `plannedTexts`, stale check applies) and `FlowDocumentHost.deliverBufferEdit` takes the expected current text and re-checks it inside the `DocumentSync.enqueueEdit` queue callback. Test correlation windows widened to 200 ms so the integration suite doesn't race the 5 ms debounce under load (8/8 stress runs green). Final read-only verify: medium concern resolved, **No blocking findings**.

**Focused evidence**: `npx tsc --noEmit`; `npx eslint` on changed files; `npx jest src/__tests__/features/flow/linkGuardian src/__tests__/features/flow/flowIndexService.test.ts src/__tests__/features/flow/documentRename.integration.test.ts src/__tests__/features/flow/markdownLinkRename.test.ts --runInBand` and the repeated integration + flowIndexService + inMemoryFiles runs (225 tests green); `npm run lint:arch`, `lint:cycles`, `lint:docs`, `lint:specs`, `lint:encoding`, `lint:dead-code` green. Gate runs at phase finish.

**Residual risk**: Phase 3–6 scope (delete impact report, external heading diff, status-bar phase publishing, Playwright/E2E permutations) intentionally not implemented here; real webview delivery is covered through registered host seam in Phase 2 and will be exercised by Phase 6 Playwright.

## spec-202-p3 — Ambiguity and deletes

- **Scope**: tasks T007–T009. Base SHA `9181833`; changed files: `src/features/flow/linkGuardian/deleteGuard.ts`, `src/features/flow/linkGuardian/moveCorrelationHost.ts`, `src/features/flow/flowIndexService.ts`, `src/features/activation/flow.ts`, `harness/checks/baselines/architecture-baseline.json`, `src/__tests__/features/flow/linkGuardian/deleteGuard.test.ts`, `src/__tests__/features/flow/linkGuardian/guardWaitsForGraph.test.ts`, `src/__tests__/features/flow/linkGuardian/linkIntegrityDeletes.integration.test.ts` (new), `specs/202-link-integrity/spec.md`, `specs/202-link-integrity/tasks.md`, `harness/state/HARNESS-FEEDBACK.md`. <!-- lint-docs-ignore -->
- **Reviewer**: one bounded fresh `flow-review` subagent (read-only, no nested fan-out), triggered by the `harness/` baseline edit and `harness/state/HARNESS-FEEDBACK.md`; reviewed the working-tree diff against `9181833`, spec/plan/tasks, focused test evidence. <!-- lint-docs-ignore -->
- **Inspected**: `deleteGuard.ts` report building/grouping/source filtering/dedupe/logging/notification/webview seam, `MoveCorrelationHost` unpaired-delete reporting before prune, `FlowIndexService` immediate-prune reporting and dependency wiring, `activation/flow.ts` registration removal, LinkHealth model/fix candidates for ambiguous cases, unit and integration tests.

**Round 1 findings and resolutions**:
- **High** — immediate non-markdown folder delete reports were unbatched (one per resource), and mixed markdown+resource folder deletes could emit duplicate folder reports across immediate and correlated paths. Fixed: bounded recent-report dedupe keyed by workspace/deletedPath/isDirectory, and source-file filtering so links from deleted/nonexistent files never change the hit set between the two paths. Added integration tests for non-markdown folder deletion and mixed folder deletion with cross-links.
- **Medium** — bulk correlation mode (>200 deletes / branch-switch bursts) intentionally prunes without per-event delete notifications; deferred with rationale: bulk mode defers to normal re-indexing and notification storms are undesirable, while the broken-links panel still updates via prune + `resolveLinks`.
- **Low** — non-watched non-resource extensions (e.g. `.json`) no longer trigger an Explorer `onWillDeleteFiles` warning; deferred with rationale: FR-005 targets docs, and tracked images/attachments remain covered.
- **Low** — hit dedupe by source/line/rawTarget undercounted duplicate identical links on one line. Fixed: removed hit dedupe (accurate counts) and added a unit test.
- **Low** — unused `Group.members` state. Removed.
- **Low** — missing tests for Show details seam, nested missing-folder root, mixed/non-markdown folder dedupe. Fixed: added webview dialog test through typed `postToWebview`, nested-folder unit test, non-markdown and mixed-folder integration tests, and missing-source exclusion test.

**Round 2 finding and resolution**:
- **Medium/High** — dedupe hashed the hit set, so a mixed folder with internal links could still produce two reports (immediate resource report included the deleted markdown note as a source before it was pruned; later flush excluded it). Fixed: source-path existence filtering in `buildDeleteImpactReports` (links from deleted files excluded immediately) and dedupe keyed on workspace/deletedPath/isDirectory; unit + integration tests updated to reproduce the cross-link case and assert one report with 2 references and no deleted-file source row.
- **Low** — 5 s dedupe window can suppress a genuine delete→restore→delete of the same path inside 5 s; accepted as a short residual window matching the correlation span.

**Re-review**: confirmed the High and Medium/High folder-dedupe findings resolved; **No remaining blocking findings**.

**Focused evidence**: `npx eslint` on changed files; `npx tsc --noEmit`; `npx jest src/__tests__/features/flow/linkGuardian/deleteGuard.test.ts src/__tests__/features/flow/linkGuardian/linkIntegrityDeletes.integration.test.ts src/__tests__/features/flow/linkGuardian/linkIntegrityPipeline.integration.test.ts src/__tests__/features/flow/flowIndexService.test.ts --runInBand` (4 suites, 48 tests passed); earlier full Jest `npm test -- --runInBand` (812 suites, 9003 tests passed); `npm run lint:all` green (typecheck, eslint, css, docs, specs, arch, cycles, contracts, commands, acceptance, evals, untracked, encoding, ratchet, dead-code). Gate runs at phase finish.

**Residual risk**: bulk bursts intentionally skip per-delete notifications; non-resource linked files (outside the watched graph extension set) rely on the broken-links panel rather than a delete warning; the 5 s report dedupe window can merge a delete→restore→delete of the same path; deferred Playwright/E2E permutations remain for Phase 6.

## spec-202-p4 — Heading coverage

- **Scope**: tasks T010–T011. Base SHA `fe37c0a`; changed files: `src/features/flow/linkGuardian/headingRenameGuard.ts`, `src/features/flow/linkGuardian/headingRenameGuardListener.ts`, `src/features/flow/linkGuardian/linkIntegrityPipeline.ts`, `src/features/flow/flowIndexService.ts`, `src/__tests__/features/flow/linkGuardian/headingRenameGuard.test.ts`, `src/__tests__/features/flow/linkGuardian/headingChange.integration.test.ts` (new), `src/__mocks__/vscode.ts`, `specs/202-link-integrity/spec.md`, `specs/202-link-integrity/tasks.md`, `harness/state/HARNESS-FEEDBACK.md`. <!-- lint-docs-ignore -->
- **Reviewer**: one bounded fresh `flow-review` subagent (`ses_d616fd954ffemZ4WZ02S5RYZAg`, read-only, no nested fan-out), triggered by the `harness/state/HARNESS-FEEDBACK.md` edit; three rounds against the same working-tree diff base. <!-- lint-docs-ignore -->
- **Inspected**: stored-heading diff/action reuse (`diffHeadingLists`, `diffStoredHeadings`, `planStoredHeadingAction`), watcher hook ordering before `indexMarkdownFileForWikilinks`, apply matrix reuse (`applyEdit`), save-in-flight suppression lifetime/refcounting/dispose, removal warning non-blocking behavior, unit/integration tests.

**Round 1 findings and resolutions**:
- **High** — watcher flush preempted an open save prompt and double-reported removals while the save listener awaited its prompt/warning. Fixed: added per-path save-in-flight suppression (`headingRenameGuardListener.ts`), skipped in `checkHeadingChange` while indexing still runs; added regression tests for prompt-pending flush and save removal.
- **Medium** — awaiting `warnRemovedHeadings` blocked watcher indexing/batch on an open notification. Fixed: logs synchronously, then fires the notification without awaiting; test asserts indexing completes with warning unresolved.
- **Medium** — AC-006 body-unchanged rename heuristic (e.g. `Setup` → `Configuration` with same body) cannot run externally because stored headings carry no section body. Deferred/accepted with rationale: no persisted body snapshot per plan's no-persistence scope; documented in spec and `HARNESS-FEEDBACK.md`; dissimilar external renames stay ambiguous and fall through to the broken-links panel.
- **Low/Medium** — awaited debounced reindex per fixed anchor serializes a nested flush. Deferred with rationale: no deadlock/recursion, deterministic graph updates before outer flush resolves; consistent with the move pipeline's reindex dependency.
- **Low** — open/clean, dirty `TextDocument` and Flow webview anchor-source coverage for heading repairs. Deferred: `applyHeadingRepair` reuses the Phase 2 apply matrix already tested per state; Phase 6 Playwright covers open-file permutations.

**Round 2 findings and resolutions**:
- **High** — suppression was released when the save listener settled, so a quick Dismiss followed by the delayed watcher flush could still auto-apply; marker was also an uncounted Set, so a second save's finally cleared the first save's suppression. Fixed: `saveInFlight` now tracks `{pending, watcherIndexed}`; `createSaveBurstTracker.didSave` reports only newly scheduled evaluations; `FlowIndexService.indexMarkdownForWatch` calls `noteHeadingWatcherIndexed` after indexing; dispose clears entries; added regression tests for quick-Dismiss+delayed-flush and second-save-while-prompt-open.
- **Low** — `void handleSettledSave(...).finally(...)` could surface an unhandled rejection. Fixed: `.catch(logError)` before `.finally`.
- **Low** — `tracker.dispose()` left `saveInFlight` entries. Fixed: dispose callback clears the map.

**Round 3**: **No blocking findings.** Lower notes deferred: stale suppression for paths that never reach `indexMarkdownForWatch` (outside workspace, graph-excluded/gitignored, missed watcher event) can skip one later external diff then clear; `noteHeadingWatcherIndexed` is unconditional even when indexing exits early; quick-Dismiss delayed-watcher test covers the rename path while removal shares the same mechanism; AC-006 body-heuristic and FR-003 per-state heading coverage remain as documented.

**Focused evidence**: `npx jest src/__tests__/features/flow/linkGuardian/headingRenameGuard.test.ts src/__tests__/features/flow/linkGuardian/headingChange.integration.test.ts --runInBand` (2 suites, 40 tests passed); `npx jest src/__tests__/features/flow/linkGuardian src/__tests__/features/flow/flowIndexService.test.ts src/__tests__/features/flow/documentRename.integration.test.ts src/__tests__/features/flow/markdownLinkRename.test.ts --runInBand` (24 suites, 271 tests passed before the final two tests were added); `npx tsc --noEmit` clean; `npx eslint` on changed files clean; `lint:docs`, `lint:specs`, `lint:arch`, `lint:cycles`, `lint:dead-code`, `lint:untracked-imports`, `lint:encoding` green. Gate runs at phase finish.

**Residual risk**: body-unchanged external heading renames stay ambiguous (no stored section body); stale in-flight suppression for skipped/never-watched paths can suppress one subsequent external heading diff; FR-003 per-state heading coverage and Phase 6 E2E/Playwright permutations remain for later phases.

## spec-202-p5 — Visibility and guard migration

- **Scope**: tasks T012–T013. Base SHA `3eb678b327d0b712653d47a4171ed24c8e9205e8`; changed files: `src/core/documentEditQueue.ts` (new), `src/features/flow/linkGuardian/linkIntegrityApply.ts` (new), `src/features/flow/linkGuardian/linkIntegrityPipeline.ts`, `src/features/flow/linkGuardian/headingRenameGuardListener.ts`, `src/features/flow/flowIndexService.ts`, `src/features/activation/flow.ts`, `src/services/flowStatusState.ts`, `src/features/flowStatusModel.ts`, `src/editor/handlers/documentSyncHandler.ts`, `src/__tests__/features/flow/linkGuardian/headingChange.integration.test.ts`, `src/__tests__/features/flow/linkGuardian/linkIntegrityPipeline.integration.test.ts`, `src/__tests__/features/flowStatusModel.test.ts`, `specs/202-link-integrity/spec.md`, `specs/202-link-integrity/tasks.md`, `harness/checks/baselines/architecture-baseline.json`, `harness/state/HARNESS-FEEDBACK.md`. <!-- lint-docs-ignore -->
- **Reviewer**: one bounded fresh `flow-review` session (`ses_d615509c7ffeYEmwIAcuA9O039`, read-only brief, no nested fan-out), triggered by the `harness/` baseline and feedback edits; reviewed the uncommitted working-tree diff (including new files) against spec 202, plan, tasks and Phase 5 intent.
- **Inspected**: save-time heading prompt removal and routing through the pipeline apply matrix, apply-matrix extraction, shared `DocumentSync` edit queue, phase status publishing and logs, Graph status item rendering, test migrations from prompt contracts to pipeline contracts, baseline removal.

**Findings and resolutions**:
- **Low** — multi-workspace/multi-move planning progress counted workspaces instead of moves. Fixed: planning progress now increments per processed move in `linkIntegrityPipeline.ts`.
- **Low** — a dirty-buffer fix waiting in the shared queue did not re-check whether the document was saved/closed while queued. Fixed: `linkIntegrityApply.ts` routes a now-clean buffer to the atomic disk write (`applied-disk`) instead of applying to a stale buffer.
- **Low** — `headingChange.integration.test.ts` asserted `isDirty` on a mock whose value was constant. Fixed: dropped the vacuous assertion; unchanged disk content and `save` not called remain the evidence.
- **Low** — save-in-flight suppression can stay latched for a path the watcher never indexes (excluded/guarded/no db), skipping one later external heading diff. Deferred with rationale: pre-existing Phase 4 suppression residual risk, unchanged by prompt removal; changing it needs a watcher-acknowledgement or TTL design.

**No blocking findings.**

**Focused evidence**: `npx tsc --noEmit` clean; `npx eslint` on changed files clean; `npx jest src/__tests__/features/flow/linkGuardian src/__tests__/features/flowStatusModel.test.ts src/__tests__/editor/handlers/documentSyncHandler.test.ts --runInBand` (23 suites, 257 tests passed, re-run after the low-fix follow-up); full Jest `npm test -- --runInBand` (813 suites, 9027 tests passed) before the low-fix follow-up; `npm run lint:arch`, `lint:cycles`, `lint:dead-code`, `lint:docs`, `lint:specs`, `lint:encoding` green. Gate runs at phase finish.

**Residual risk**: pre-existing save-in-flight suppression latch for never-indexed paths; per-state open-file permutations for heading/save repairs remain covered by Phase 6 Playwright; concurrent pipeline operations share one last-writer status snapshot.
