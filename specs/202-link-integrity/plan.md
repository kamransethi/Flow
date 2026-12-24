# Implementation Plan: link-integrity

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-22

## Approach

Add a detection layer in front of the existing repair engine; do not rebuild
the engine. A pure `MoveCorrelator` pairs watcher delete+create events by
content hash within a short window; a `LinkIntegrityPipeline` consumes moves
from every source (correlator, `onDidRenameFiles`, in-editor
`document:renamed`), deduplicates, builds the existing
`buildBatchRenamePlan`, and applies it per the apply matrix. Existing pieces
reused unchanged: plan builder (`renameEditPlan.ts`), heading heuristics
(`headingRenameGuard.ts`), ignore list (`linkIgnore.ts`), impact queries
(`linkImpactQuery.ts`), fix candidates (`linkHealthFix.ts`), status bar state
(`flowStatusState`), `DocumentSync` edit queue, notification helpers.

**Sequencing (owner decision)**: implement only after `wikilinks-core`
merges into `develop` — it already rewrites `renameGuard.ts` and
`renameEditPlan.ts` and adds wikilink-backlink repair this pipeline depends
on. Branch from post-merge `develop`.

## Architecture and contracts

- **`MoveCorrelator`** (new, pure, host): fed
  `{deleted(path, hash)} | {created(path, hash)}` events plus a wall clock for
  tests. Emits `move(oldPath, newPath)` | `delete(path, hash)` |
  `create(path)` decisions when the window closes. Cap: bursts above N
  pending deletes (default 200) skip pairing and emit `bulk` so a branch
  switch defers to normal re-indexing. No vscode imports.
- **Pipeline trigger point**: `FlowIndexService` currently prunes a deleted
  doc's row immediately (`handleFileDeleted`). Change: on a delete event for
  an indexed `.md`, snapshot `(relPath, hash, stored headings)` from the DB
  and defer the prune decision until the correlator window closes; pair →
  move (row migrates via the existing rename path), no pair → prune +
  FR-005 report. Creates index as today, but the correlator pairs before
  `indexMarkdownFileForWikilinks` runs.
- **Apply matrix** (FR-003): per file state at apply time —
  closed/clean → atomic disk write (tmp + rename, Windows retry per
  `RECIPES.md § Windows`), watcher reindexes naturally; dirty `TextDocument`
  → `WorkspaceEdit` rebuilt from current text, leave dirty, serialize via the
  `DocumentSync` queue; dirty Flow webview buffer → targeted host→webview
  document update; divergent double-dirty → skip + log + panel. This removes
  today's `WorkspaceEdit`-on-closed-files path (`renameGuard.ts:252`,
  `headingRenameGuardListener.ts:184`) that leaves fixes unsaved on disk.
- **Heading diff for external changes** (FR-006): in the watcher flush, before
  indexing a changed `.md`, read the DB's stored headings for that path and
  run the existing `diffHeadings`/`planHeadingSaveAction` on
  `(storedHeadings → new content)`. The save-time listener stays; the
  pipeline dedupes (a save already repaired → diff is empty).
- **Message contracts**: any host→webview fix delivery uses the existing
  typed document-sync seam (`postToWebview`); no new message types unless the
  webview fix delivery needs one — then it is added to
  `src/shared/messageTypes.ts` with a handler (lint:message-contracts).
- **State**: pipeline status publishes via `services/flowStatusState.ts`
  (ADR 0017 — no second status bar); per-move/per-delete decisions and
  applied edits log to the shared Flow output channel. No persistence, no
  new settings.

## Files and layers

| Area | Change | Test layer |
| --- | --- | --- |
| `src/features/flow/linkGuardian/moveCorrelator.ts` (new) | Pure correlation state machine | Jest unit, no vscode mocks | <!-- lint-docs-ignore -->
| `src/features/flow/linkGuardian/linkIntegrityPipeline.ts` (new) | Dedupe + plan + apply matrix + log/status | Jest unit (injected fs/vscode seams) + integration | <!-- lint-docs-ignore -->
| `src/features/flow/flowIndexService.ts` | Windowed delete/create handling; correlator wiring; drop immediate prune | Jest integration (existing suite) |
| `src/features/flow/linkGuardian/renameGuard.ts` | Explorer events feed the pipeline; notification prompt removed | Migrate existing tests |
| `src/features/flow/linkGuardian/deleteGuard.ts` | Deduped folder-aware report only | Migrate existing tests |
| `src/features/flow/linkGuardian/headingRenameGuardListener.ts` | External-change heading diff via the flush hook | Extend `headingRenameGuard.test.ts` |
| `src/__tests__/e2e/` (new spec) | Driver performs `fs.rename`/delete outside VS Code; assert disk content, log, graph | E2E (`launchVSCode`) |
| Playwright | Open-file permutations: dirty TextDocument merge, webview-open delivery | `test:playwright` |

## Risks and out of scope

- **Windows file locks** on the apply write: tmp+rename with
  `maxRetries`/`retryDelay` per the recipes; a failed write logs and leaves
  the link in the broken-links panel (never silent).
- **Correlation misses** (rename + content edit in one external step, hash
  mismatch): fall through to FR-004 reporting. Deliberate: no guessing.
- **Timing**: window must be short (default ~2 s) so real deletes report
  promptly; configurable constant, not a setting.
- **sql.js memory on huge vaults** is the status quo; correlation adds only
  a bounded pending set.
- Out of scope: startup reconciliation, `[[DELETED]]` placeholders, hard
  editor lock, cross-workspace-folder moves, new settings — see spec
  Out of scope.
