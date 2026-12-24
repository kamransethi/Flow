# Implementation Plan: worktree-tmp-cleanup

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-22

## Approach

- Replace `git worktree remove` with a non-destructive rename into a sibling `.trash` directory: rename fails harmlessly on Windows when a process holds the worktree as cwd, so the registered worktree stays usable; on success run `git worktree prune`, delete the branch ref only while the base contains its commit, delete the trashed directory, and sweep leftover trash next run.
- Extend `planCleanup` with unregistered leftover directories under `.opencode/worktrees` (no `.git`, not registered) and let `applyCleanup` remove them plus a same-named merged, unchecked-out branch.
- Add `harness/lib/scratch.js` with `pruneScratch(main)` that clears the repo scratch directory except its waves directory and the wave-chain lock, dropping logs of `done` waves from the manifest.
- Keep `finishFeature` returning the same shape; log the `keep` reason for the finished branch when it was not removed.

## Architecture and contracts

- Layer: harness Node scripts only (no `src/` change).
- `worktreeCleanup` exports stay the same; `scratch.js` is a new pure-fs helper used by `session-start.js`.
- No message types, persistence, or VS Code API involved.

## Files and layers

- `harness/lib/worktreeCleanup.js` — cleanup mechanics and orphan/trash sweeps; covered by `harness/tests/cleanWorktrees.test.ts`.
- `harness/lib/finishFeature.js` — kept-worktree log; covered by `harness/tests/finishFeature.test.ts`.
- `harness/lib/scratch.js` — scratch pruning; covered by new `harness/tests/scratch.test.ts`.
- `harness/bin/session-start.js` — calls `pruneScratch`; covered by CLI test in `harness/tests/sessionStart.test.ts`.
- `harness/docs/WORKFLOW.md` and this spec folder — documentation (`lint:docs`, `lint:specs`).

## Risks and out of scope

- A locked worktree is removed a session later rather than at finish time; this is intentional on Windows and reported.
- Renaming a worktree while another process has an open file inside may still leave a trash entry; the `.trash` sweep retries it, and the registered path is already gone.
- Existing legacy orphans/branches/scratch were cleaned once directly; this change prevents recurrence and recovers new orphans.
