# Feature Specification: link-integrity

**Spec**: `202-link-integrity`
**Mockup**: `(manual)`
**Created**: 2026-12-22
**Status**: Draft
**Workflow**: spec-kit

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: Make link repair a backbone feature: any file or folder rename or
  move — however it happened (VS Code Explorer, OS file manager, `mv`, git,
  sync client) — automatically fixes the backlinked files using the knowledge
  graph, with no prompt and no missed corrections. Deletes of linked docs and
  heading changes are reliably detected and reported from every source too.
- **Scope**: A link-integrity pipeline in the extension host: (1) live
  delete+create correlation into moves using the DB's per-document content
  hash; (2) automatic repair of definite matches via the existing plan builder;
  (3) an apply matrix that routes each fix to the authoritative copy (disk vs
  dirty buffer vs Flow webview editor); (4) deduped impact reports for deletes;
  (5) heading-change detection on any content source, not just VS Code saves.
- **Assumptions / exclusions**: Startup reconciliation (moves made while the
  editor was closed) is excluded by owner decision — live-watcher detection
  only. No hard editor lock. Deletes are reported, never auto-mutated.
  Implementation is sequenced after the unmerged `wikilinks-core` branch merges
  (it already adds wikilink-backlink repair to the same files this spec
  touches).
- **Confirmed paraphrase** (owner, 2026-12-22): auto-apply definite fixes with
  the open-file permutations handled carefully; deleted links stay report-only
  (CLI/AI-agent fix path), not `[[DELETED]]` placeholders; live-only detection;
  spec now, implement after `wikilinks-core` merges.

## Approaches considered

- **Option 1 — rebuild the guards from the ground up.** Rejected: the repair
  engine (plan builder, DB hash/headings primitives, ignore list, atomic apply
  helpers, watcher coordination) is sound and tested; only the event plumbing
  around it is wrong. See [assessment.md](assessment.md).
- **Option 2 — keep Explorer-event guards and patch individual holes.**
  Rejected: external renames/deletes have no Explorer event to patch onto;
  the gap is structural (no correlation layer), not per-event.
- **Option 3 (chosen) — a Link Integrity Pipeline in front of the existing
  engine.** One pipeline consumes moves from every source (watcher correlation,
  `onDidRenameFiles`, in-editor `document:renamed`), deduplicates, builds the
  existing plan, and applies it deterministically per the apply matrix.
- **Delete handling: `[[DELETED]]` placeholders.** Rejected: a placeholder is
  itself an unresolved wikilink the graph flags as newly broken, and it mutates
  content on events that may be correlation misses. Chosen: always report
  (deduped, folder-aware); the broken-links panel, CLI and LM tools perform any
  content surgery.
- **Locking: hard editor lock during scans.** Rejected: scans are read-only;
  locking editing for a background scan costs more than it protects. Chosen:
  the apply matrix (authoritative-copy routing) plus the existing serialized
  edit queue; no lock.
- **Undo: single cross-file `WorkspaceEdit` undo.** Relaxed: closed-file fixes
  are atomic disk writes, which are not on VS Code's undo stack. Durability
  (fixes actually reach disk) beats a fragile cross-file undo; every fix is
  logged to the Flow output channel for audit.

## Problem

Users routinely rename or move files and folders, or delete linked docs,
outside VS Code — and the Link Guardian never notices: its triggers
(`onDidRenameFiles`, `onWillDeleteFiles`, `onWillSaveTextDocument`) only fire
for operations performed inside VS Code. Even for Explorer renames, repair
requires clicking a transient prompt, and fixes to closed files may never
reach disk because `WorkspaceEdit` leaves them dirty in memory while the
post-fix re-index reads the old disk content and skips. Full evidence and
ranking in [assessment.md](assessment.md).

## User scenarios

- As a user, I rename a note in my OS file manager (or `git mv`, or a sync
  tool moves it) so that every `[[wikilink]]` and markdown link to it in the
  vault is fixed automatically, without prompts.
- As a user, I move a folder of notes to another vault location so that both
  inbound backlinks and the moved files' own relative links are re-based, and
  files I had open keep my unsaved edits merged with the fix.
- As a user, I delete a doc that other notes link to — from anywhere — so
  that I get one clear report of the now-broken references I can act on via the
  panel, CLI or AI agent.
- As a user, an external tool or agent edits a heading other notes anchor to,
  so that the anchors are repaired exactly as if I had renamed it in the
  editor.

## Requirements

- **FR-001**: Deleted-and-recreated markdown files are correlated into moves:
  when an indexed `.md` path disappears and a new `.md` path appears within a
  short correlation window with an identical content hash, the extension
  treats it as one move (old path → new path). A folder move is the common
  case of N paired files sharing an old/new location prefix. Bursts above a
  size cap (bulk syncs such as branch switches) skip correlation and defer to
  normal re-indexing.
- **FR-002**: A detected move with a definite match is applied automatically —
  no prompt: backlinks (markdown links and wikilinks) are rewritten and moved
  files' own relative links re-based using the existing plan builder; the
  result is logged to the Flow output channel with per-link detail and a
  success toast. Moves reported by multiple sources (correlation,
  `onDidRenameFiles`, in-editor rename) are deduplicated; re-applying the
  same move is a no-op. The existing `linkGuardian.autoFixOnRename` setting
  gates this; when off, moves are logged and reported but not edited.
- **FR-003**: Every fix reaches the copy of the file that is authoritative,
  per the apply matrix (see [assessment.md](assessment.md)): closed
  files and files open clean are fixed by atomic disk write (tmp + rename);
  files dirty in a `TextDocument` are fixed in the buffer via `WorkspaceEdit`
  rebuilt from current text and left dirty; files dirty in the Flow webview
  editor are fixed via the existing host→webview document seam
  (`DocumentSync`); files dirty in two editors with divergent buffers are
  skipped and reported. Disk is never written under a dirty buffer.
- **FR-004**: Ambiguous cases are never guessed: a delete without a paired
  create, a create whose hash matches multiple deleted docs, or a
  rename-with-edit (hash changed) produces no content edit — the affected
  links are reported to the broken-links panel with fix candidates, as today.
- **FR-005**: Deleting a doc that has backlinks — from the Explorer or
  externally — produces exactly one deduped impact report per delete event
  (folder-aware: one report for a folder, not one per file), logged with
  per-link detail and surfaced once; no content is mutated. The existing
  `linkGuardian.warnOnDelete` setting gates the surfaced notification.
- **FR-006**: Heading changes are detected from any content source: when a
  file's changed content is indexed (watcher flush or editor save alike), the
  stored headings are diffed against the new content using the existing
  confidence heuristics before the index overwrites them. A confident rename
  whose old anchor has backlinks is auto-fixed; a removed heading with
  backlinks is reported. The existing `linkGuardian.headingRenameRepair`
  setting gates this.
- **FR-007**: While a scan or apply is in flight, pipeline state publishes
  through the shared Flow status bar seam (ADR 0017: state, not a second bar)
  and every phase is logged to the shared Flow output channel. Saves to files
  being fixed in-memory are serialized through the existing per-document edit
  queue; no editor lock is imposed.

## Clarifications

- Owner (2026-12-22): auto-apply chosen over prompts; the open-file
  permutations must be handled carefully — resolved as the apply matrix
  (FR-003, detailed in [assessment.md](assessment.md)).
- Owner (2026-12-22): deleted links are report-only (CLI/AI-agent fix path);
  `[[DELETED]]` placeholder insertion rejected.
- Owner (2026-12-22): live-watcher detection only; startup reconciliation is
  out of scope.
- Owner (2026-12-22): write this spec now; implement after the `wikilinks-core`
  branch merges, on top of it (its `collectWikilinkBacklinks` already extends
  `renameGuard.ts`/`renameEditPlan.ts`).

## Acceptance criteria

- **AC-001** (FR-001): A pure-correlator unit suite proves: delete+create with
  equal hash pairs into one move; delete alone is a delete; create alone is a
  new file; hash-mismatched pairs do not pair; a >cap burst skips correlation;
  N paired files under a common prefix fold into one folder move.
- **AC-002** (FR-002): An integration test simulates an external move
  (`fs.rename` on a temp workspace) of a doc with backlinks and asserts the
  backlink file on disk contains the new target, the output log records the
  move with per-link detail, and the graph resolves the link afterwards.
- **AC-003** (FR-003): Per-state checks: a closed file's fix is present on
  disk after the pipeline (no dirty document left behind); an open dirty
  `TextDocument` keeps the user's unsaved edits merged with the fix and is
  not saved automatically; a fix to a file open in the Flow webview editor
  arrives via the document seam; a file dirty in two editors is skipped and
  reported.
- **AC-004** (FR-004): A rename-with-edit (content changed between delete and
  create) applies no content edit and surfaces the broken link in the
  broken-links panel with fix candidates.
- **AC-005** (FR-005): An externally deleted doc with 2 backlinks yields
  exactly one impact report; deleting a folder containing N linked files
  yields one report, not N.
- **AC-006** (FR-006): Externally changing a heading (file edited on disk
  while no editor is open) that other files anchor to results in the anchors
  being fixed, using the same heuristics as editor-save repairs.
- **AC-007** (FR-007): During a large simulated cascade, the shared Flow
  status bar shows the pipeline's state and the output channel logs each
  phase; no save to an in-flight file is lost (serialized by the edit queue).

## Out of scope

- Startup reconciliation of moves made while the editor was closed (owner
  decision; broken-links panel covers detection).
- Wikilink backlink repair itself: lands with the `wikilinks-core` merge; this
  spec builds on it and must not duplicate it.
- Any new settings: the existing `linkGuardian.autoFixOnRename`,
  `linkGuardian.warnOnDelete` and `linkGuardian.headingRenameRepair` gates
  are reused.
- Repair of links inside non-markdown formats (diagram sources, drawings).
- Hard editor locking and `[[DELETED]]` placeholder insertion (rejected in
  Approaches considered).
- Moves across workspace folders (existing edge case, unchanged; re-evaluate
  after the pipeline lands).

## Testing

- Layer: `harness/docs/TESTING.md` — pure correlation and plan logic as Jest
  unit tests (no vscode mocks); watcher/pipeline wiring as Jest integration
  following `documentRename.integration.test.ts`; real-`fs.rename` external
  moves as E2E (`launchVSCode` fixture, driver performs the rename outside VS
  Code); Flow-editor open-file cases as Playwright.
- Proof: AC-001 → correlator unit suite; AC-002, AC-004, AC-005 → integration
  suite; AC-003, AC-006 → Playwright + integration; AC-007 → integration +
  manual status-bar verification under a large cascade.
- `npm run gate`.

## Files

Planned (implementation is sequenced after the `wikilinks-core` merge; none
modified yet — see [plan.md](plan.md) for the full inventory):

| File | Role |
| --- | --- |
| `src/features/flow/linkGuardian/moveCorrelator.ts` (new) | Pure delete+create → move correlation | <!-- lint-docs-ignore -->
| `src/features/flow/linkGuardian/linkIntegrityPipeline.ts` (new) | Dedupe, plan, apply matrix, log, status | <!-- lint-docs-ignore -->
| `src/features/flow/flowIndexService.ts` | Windowed delete handling feeding the correlator |
| `src/features/flow/linkGuardian/renameGuard.ts`, `deleteGuard.ts`, `headingRenameGuardListener.ts` | Migrated from prompt flows onto the pipeline |

Phase 1 (correlation core, 2026-12-22) built:

- `src/features/flow/linkGuardian/moveCorrelator.ts` (new): pure `MoveCorrelator` with injectable clock, `record(event)` and `flush(now)`, returning `move` / `delete` / `create` / `bulk` decisions. It pairs only unique 1:1 content-hash matches inside the 2 s window, waits for the earliest member's window to close before deciding, folds two or more pairs sharing an old/new folder prefix (with identical relative paths) into one `isDirectory` move, and latches bulk mode when pending deletes exceed the 200 cap.
- `src/__tests__/features/flow/linkGuardian/moveCorrelator.test.ts` (new): unit suite covering pair, unpaired delete/create, hash mismatch, window boundary, multi-candidate ambiguity, burst cap + latch release, folder folding (POSIX and Windows separators) and unrelated-pair fallback.

Phase 2 (pipeline and apply matrix, 2026-12-22) built:

- `src/features/flow/linkGuardian/moveCorrelationHost.ts` (new): per-workspace correlation host wired into `FlowIndexService` — snapshots `(relPath, hash, stored headings)` before a markdown delete, defers the prune decision until the 2 s window closes, records new markdown creates with a content hash before indexing, pairs via `MoveCorrelator`, folds folder moves, falls back to normal prune/index in bulk mode, and dispatches paired moves to the pipeline (migrating rows via the existing rename path, not pruning them).
- `src/features/flow/linkGuardian/linkIntegrityPipeline.ts` (new): single consumer of moves from the correlator, `onDidRenameFiles` and `document:renamed`; deduplicates by workspace/old/new path (re-apply is a no-op), builds the existing `buildBatchRenamePlan`, gates edits on `linkGuardian.autoFixOnRename`, logs per-move/per-link detail to the shared Flow output channel and flashes a success toast. Apply matrix: closed or open-clean files get an atomic disk write (sibling temp + rename, retry on Windows lock errors); dirty `TextDocument`s get a `WorkspaceEdit` rebuilt from their current text and are left dirty; Flow-editor buffers are delivered through the registered document host seam (`DocumentSync` queue + `UPDATE`); divergent double-dirty buffers are skipped and logged; failed writes are logged and left in the broken-links panel.
- `src/editor/flowDocumentHosts.ts` (new): registry of Flow-editor document hosts; `MarkdownEditorProvider` registers a `deliverBufferEdit` that serializes through `DocumentSync.enqueueEdit`, applies the edit to the buffer and forces an `updateWebview`.
- `src/features/flow/flowIndexService.ts`: constructor options for test clock/window/debounce, `submitMoves` forwarding to the pipeline, correlation host wiring, single-file and folder graph migration via `handleDocumentRename`/nested markdown re-index, and removal of the immediate pruned delete path for indexed markdown.
- `src/features/flow/linkGuardian/renameGuard.ts`: now a thin `onDidRenameFiles` feeder to the pipeline (no prompt, no direct plan application).
- `src/features/flow/flowInit.ts`: `document:renamed` now submits moves to the pipeline.
- `src/features/activation/flow.ts`: wires `registerRenameGuard` to `flowIndexService.submitMoves`.
- `src/__tests__/features/flow/linkGuardian/linkIntegrityPipeline.integration.test.ts` (new): external `fs.rename` watcher-move end-to-end (disk fix, per-link log, toast, graph resolution), closed-file disk write with no open/dirty document, dirty-buffer merge from current text left dirty, stale dirty-buffer skip, Flow webview seam delivery, divergent double-dirty skip+report, cross-source re-apply no-op, partial-folder degradation and whole-folder move (backlinks + row migration), auto-fix-off gating, and Explorer `onDidRenameFiles` feeding.
- `src/__tests__/features/flow/flowIndexService.test.ts`: test service uses short correlation/debounce windows for the deferred-create path.
- `harness/checks/baselines/architecture-baseline.json`: removed the now-unused `renameGuard.ts` show-message baseline entry (the prompt was removed).

Phase 3 (ambiguity and deletes, 2026-12-22) built:

- `src/features/flow/linkGuardian/deleteGuard.ts`: now a deduped, folder-aware report module (no `onWillDeleteFiles` registration). `buildDeleteImpactReports` ignores paths that exist again, folds deleted files under a missing folder into one directory report, excludes links sourced from files deleted in the same batch or no longer on disk, and keeps duplicate identical hits; `reportDeleteImpacts` logs one `Deleted: <path> — N reference(s) now broken` block with per-link detail to the shared Flow channel, always logs, gates the single warning per report on `linkGuardian.warnOnDelete` (`Show details` opens the existing delete-impact dialog through typed `postToWebview`, QuickPick fallback), and dedupes the same path report across immediate resource and deferred markdown deletes for 5 s. Ambiguous/unpaired deletes stay report-only and never edit content; broken links + fix candidates remain the `LinkHealthModel`/`linkHealthFix` path.
- `src/features/flow/linkGuardian/moveCorrelationHost.ts`: unpaired delete decisions call `reportDeletes(workspacePath, db, paths)` before pruning, so the snapshot still holds their backlinks; reports are skipped in bulk mode.
- `src/features/flow/flowIndexService.ts`: feeds `reportDeleteImpacts` to the correlation host and reports the immediate-prune delete branch before `pruneDeletedDocument`.
- `src/features/activation/flow.ts`: removed the `registerDeleteGuard` wiring (the per-file `onWillDeleteFiles` notification is replaced by watcher-driven reports, covering external deletes).
- `src/__tests__/features/flow/linkGuardian/linkIntegrityDeletes.integration.test.ts` (new): external single-doc delete yields one report with two backlinks, per-link log and one warning; deleted folder with N linked files yields one folder report; `warnOnDelete` off logs without warning; rename-with-edit and multi-candidate hash creates apply no content edits and leave broken links with fix candidates in the Link health model.
- `src/__tests__/features/flow/linkGuardian/deleteGuard.test.ts`: unit coverage for report folding, source exclusion, dedupe and recreated-path skip.
- `src/__tests__/features/flow/linkGuardian/guardWaitsForGraph.test.ts`: dropped the removed delete-guard listener case.
- `harness/checks/baselines/architecture-baseline.json`: removed `deleteGuard.ts` `raw-post-message` and `show-message` baseline entries (now uses `postToWebview` and notification helpers).

Phase 4 (heading coverage, 2026-12-22) built:

- `src/features/flow/linkGuardian/headingRenameGuard.ts`: extracted the shared `diffHeadingLists` rules and added `diffStoredHeadings` (stored DB headings → new content, no section-body signal) plus `planStoredHeadingAction`, sharing backlink/wikilink selection with `planHeadingSaveAction` (own-file anchors excluded).
- `src/features/flow/linkGuardian/linkIntegrityPipeline.ts`: `checkHeadingChange` (gated by `linkGuardian.headingRenameRepair`) diffs stored DB headings before indexing a changed markdown file; a confident rename auto-applies `buildAnchorRewriteEdits` through the existing apply matrix (atomic disk write, dirty `TextDocument` buffer, Flow webview seam, divergent skip) with per-link log and success flash; removals use the shared warning report.
- `src/features/flow/flowIndexService.ts`: watcher-driven markdown indexing runs the heading diff before `indexMarkdownFileForWikilinks` (isolated in try/catch so indexing still proceeds) and marks the saved content as watcher-indexed afterwards.
- `src/features/flow/linkGuardian/headingRenameGuardListener.ts`: exported shared `logHeadingAnchorFix` and `warnRemovedHeadings`; tracks save-in-flight per path (pending save evaluations plus watcher-index acknowledgement, disposed with the guard) so the watcher path never preempts an open save prompt or double-reports a save removal, even across quick Dismiss or a second save while a prompt is open; save-time listener behavior is otherwise unchanged.
- `src/__tests__/features/flow/linkGuardian/headingRenameGuard.test.ts`: stored-heading diff and action unit tests (similar rename, dissimilar ambiguous without body, removal, additions, markdown/wikilink backlinks, no-backlink no-op).
- `src/__tests__/features/flow/linkGuardian/headingChange.integration.test.ts` (new): external watcher heading rename repairs markdown and wikilink anchors on disk, logs and re-indexes; a second watcher pass is a no-op; external removal reports once, indexes without waiting on its warning, and edits nothing; dissimilar external rename does not guess; setting off gates repair/report; save-path listener still repairs and a following watcher pass does not double-apply; watcher flush stays suppressed while a save prompt is open, after a quick Dismiss until indexing, and while a second save's prompt is open.
- `src/__mocks__/vscode.ts`: added the `TextDocumentSaveReason` enum for the save-listener integration test.

Phase 5 (visibility and guard migration, 2026-12-22) built:

- `src/core/documentEditQueue.ts` (new): per-document edit queue shared by `DocumentSync.enqueueEdit` and the Link Integrity Pipeline, so in-memory fixes serialize behind saves/webview edits for the same document.
- `src/editor/handlers/documentSyncHandler.ts`: `enqueueEdit` delegates to the shared core queue.
- `src/features/flow/linkGuardian/linkIntegrityApply.ts` (new): extracted the Phase 2 apply matrix (`applyIntegrityEdit` plus `EditOutcome`, `isAppliedOutcome`, `pathKey`, `relFromWorkspace`); dirty `TextDocument` fixes now enter the shared document edit queue and stale/divergent/host checks are unchanged.
- `src/features/flow/linkGuardian/linkIntegrityPipeline.ts`: pipeline phases publish `GraphStatus.pipeline` through `updateFlowStatus` and log `[LinkIntegrity] phase: <phase>` to the shared Flow channel; added public `applyHeadingAction` shared by watcher and save paths; removed the inline apply matrix in favour of `linkIntegrityApply.ts`.
- `src/services/flowStatusState.ts` / `src/features/flowStatusModel.ts`: added the optional `pipeline` phase state to the Graph slice and render it (`Checking links`, `Fixing links`, `Re-indexing links` with progress) in the shared Flow status bar Graph item/tooltip (ADR 0017).
- `src/features/flow/linkGuardian/headingRenameGuardListener.ts`: removed the save-time heading "Fix now"/"Dismiss" prompt and the direct `WorkspaceEdit` apply; save-time heading actions now route through the pipeline apply matrix (disk write for closed/clean files, buffer edit for dirty documents, webview seam, divergent skip). Removal warnings go through `showWarningWithActions`; save-in-flight suppression remains until the watcher indexes.
- `src/features/flow/flowIndexService.ts`: `applyHeadingAction` bridge exposes the pipeline apply matrix to the save listener.
- `src/features/activation/flow.ts`: wires `registerHeadingRenameGuard` to the pipeline apply matrix.
- `src/__tests__/features/flow/linkGuardian/headingChange.integration.test.ts`: migrated save-path tests to the no-prompt pipeline contracts (auto disk apply, dirty-buffer merge left dirty, removal reported once, in-flight watcher suppression).
- `src/__tests__/features/flow/linkGuardian/linkIntegrityPipeline.integration.test.ts`: added status-bar phase publishing/phase-log coverage and DocumentSync queue serialization of a dirty-buffer fix (AC-007).
- `src/__tests__/features/flowStatusModel.test.ts`: pipeline phase presentation coverage for the Graph item.
- `harness/checks/baselines/architecture-baseline.json`: removed the now-unused `headingRenameGuardListener.ts` `show-message` entry.
