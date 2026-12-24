# Feature Specification: worktree-tmp-cleanup

**Spec**: `206-worktree-tmp-cleanup`
**Mockup**: `(manual)`
**Created**: 2026-12-22
**Status**: Implemented (2026-12-22)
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

- **Goal**: finished features remove their worktree and branch reliably on Windows, legacy unregistered worktree leftovers are recoverable, and the repo scratch directory (`tmp`) is cleared at session start.
- **Scope**: `harness/lib/worktreeCleanup.js`, `harness/lib/finishFeature.js`, `harness/bin/session-start.js`, new `harness/lib/scratch.js`, their harness tests, and `harness/docs/WORKFLOW.md`. One-off cleanup of the existing 23 orphan checkouts, 22 merged branches and the repo scratch directory was done before this spec.
- **Assumptions / exclusions**: only `.opencode/worktrees` is harness-owned; active unmerged worktrees stay untouched; wave logs stay in the `tmp` waves directory and logs of `done` waves are pruned; an unregistered directory without `.git` is a leftover, not a live worktree.
- **Confirmed paraphrase**: owner confirmed deleting the existing orphans/branches/scratch now, and clearing the repo scratch directory at each `session:start` while keeping the wave logs and the wave-chain lock.

## Approaches considered

- **Option 1**: `git worktree remove` inside finish and retry later. Rejected: on Windows git unlinks the worktree metadata before failing to delete the cwd-locked root, leaving an unrecoverable orphan that `git worktree list` no longer sees.
- **Option 2**: defer every removal to the next session. Rejected as the only path: it leaves removable worktrees behind when nothing holds them.
- **Option 3**: rename the worktree into a sibling `.trash` directory first, `git worktree prune`, delete the merged branch, then delete the trashed directory; if the rename is refused (directory held as cwd) keep the registered worktree intact for the next cleanup. Chosen.

## Problem

`finish-feature` / `wave:finish` run with the feature worktree as the process cwd. On Windows `git worktree remove` cannot delete that directory, but it has already removed the `.git` file and git's worktree registration before failing: the checkout stays as an unregistered ~400 MB directory, `planCleanup` cannot see it, the branch is not deleted, and the finish log says `No worktree was finished.` Repo scratch (`tmp`, 218 MB of agent scratch and wave logs) has no pruning at all.

## User scenarios

- As the owner, I finish or wave-finish a feature from its worktree and never accumulate orphan checkouts or merged branches.
- As the owner, a worktree that was busy at finish time is removed by the next `session:start` (or `clean-worktrees --apply`) without losing the finished branch.
- As the owner, starting a session clears old repo scratch so it does not grow into hundreds of megabytes.

## Requirements

- **FR-001**: `applyCleanup` removes a finished worktree without calling `git worktree remove` on a directory that may be cwd-locked: unlink links, rename it into a sibling `.trash`, `git worktree prune`, delete its merged branch, then delete the trashed directory. If the rename is refused, the registered worktree, its branch and metadata stay intact and the reason (directory in use) is reported; a later cleanup removes it once released.
- **FR-002**: cleanup reports unregistered leftover directories under `.opencode/worktrees` (no `.git` entry, not registered) as `remove`, deletes them, deletes a same-named merged branch that no worktree checks out, and sweeps leftover `.trash` directories under worktree parents.
- **FR-003**: `finish-feature` logs why the finished branch's worktree was kept when it was not removed, and the final "leave the worktree" message appears only when the worktree was actually removed.
- **FR-004**: `session:start` (unless `--no-clean`) clears everything in the main checkout's scratch directory except the `tmp` waves directory and the wave-chain lock, and removes wave logs for waves whose manifest status is `done` while keeping logs for running, failed and pending waves.
- **FR-005**: `WORKFLOW.md` documents deferred worktree removal when the directory is in use and the session-start scratch clearing.

## Clarifications

- None.

## Acceptance criteria

- **AC-001** (FR-001): a Windows test with a child process holding the worktree as cwd runs cleanup; the worktree stays registered and clean with its branch, reports the directory-in-use reason, and after the child exits a second cleanup removes the worktree, branch and directory; the existing finished-worktree tests still remove normally.
- **AC-002** (FR-002): `clean-worktrees --apply` removes an unregistered `.opencode/worktrees/<name>` leftover, deletes a same-named merged branch and its `.trash` leftovers.
- **AC-003** (FR-003): `finishFeature` keeps the worktree registered and the branch when cwd-locked and logs the kept reason instead of `No worktree was finished.`; the normal path still returns `removed: ["feat/x"]`.
- **AC-004** (FR-004): `pruneScratch` test proves scratch files/dirs and done-wave logs are removed, while `tmp` waves non-done logs and `wave-chain.lock` survive; a session-start CLI test proves the wiring.
- **AC-005** (FR-005): `lint:docs` and `lint:specs` pass with the updated `WORKFLOW.md` and spec traceability.

## Out of scope

- Changing how OpenCode or shells release their working directory; clearing worktrees that are locked or dirty; deleting unmerged branches.
- Reworking repo scratch usage by agents beyond the session-start clear.

## Testing

- Layer: harness Jest unit/integration tests.
- Proof: `npx jest harness/tests/cleanWorktrees.test.ts harness/tests/finishFeature.test.ts harness/tests/sessionStart.test.ts harness/tests/scratch.test.ts --runInBand` covers AC-001 to AC-004; `npm run lint:specs` and `npm run lint:docs` cover AC-005; `npm run gate` covers the branch.
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `harness/lib/worktreeCleanup.js` | Trash rename cleanup, kept-reason reporting, orphan and trash sweep |
| `harness/lib/scratch.js` | Clears repo scratch and done-wave logs |
| `harness/lib/finishFeature.js` | Reports a kept feature worktree reason |
| `harness/bin/session-start.js` | Calls scratch pruning unless `--no-clean` |
| `harness/tests/cleanWorktrees.test.ts`, `finishFeature.test.ts`, `sessionStart.test.ts`, `scratch.test.ts` | Regression and new checks |
| `harness/docs/WORKFLOW.md` | Finish/cleanup and scratch documentation |
