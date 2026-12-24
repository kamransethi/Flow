# Review — worktree-tmp-cleanup (spec 206)

- **Scope**: harness-only change (`harness/lib/worktreeCleanup.js`, `harness/lib/scratch.js`, `harness/lib/finishFeature.js`, `harness/bin/session-start.js`, `harness/tests/*`, `harness/docs/WORKFLOW.md`) plus `specs/206-worktree-tmp-cleanup/`.
- **Base SHA**: `c7470ce`. **Reviewed commits**: `1d31f6f` (implementation), `7015cac` (first-round fix), `1c22c6a` (low-finding cleanup).
- **Reviewer**: one bounded fresh reviewer subagent (two rounds, read-only; session `ses_d6121fe54ffeliiV4BqwEcakR4`). Files inspected: the diff above and current `harness/lib/worktreeCleanup.js`, `harness/lib/finishFeature.js`, `harness/lib/scratch.js`, the four harness test files and `WORKFLOW.md`.

## Round 1 findings and resolutions

| Severity | Finding | Resolution |
| --- | --- | --- |
| High | Orphan/`.trash` deletion called recursive `rmSync` without unlinking top-level Windows junctions, risking deletion of the junction target | `removeTrashed` now runs `unlinkWorktreeLinks` first and bails out if a link cannot be unlinked; regression test with a linked target added |
| Medium | Trash sweep covered every parent of any worktree, so a worktree outside `.opencode/worktrees` could have an unrelated sibling `.trash` wiped | `sweepTrash` now only sweeps `<repo>/.opencode/worktrees/.trash`, skipping protected names; test updated |
| Medium | `finishFeature` still logged `No worktree was finished.` before the kept reason | Summary is suppressed when the feature worktree is kept; test asserts the line is absent |
| Medium | If `update-ref -d` failed after the rename, the worktree was marked kept but the trashed directory was swept and the branch left orphaned | Branch ref deletion now happens before prune with rollback of the rename on failure; a lock-file test proves the worktree stays registered and intact until the fault clears |
| Low | An orphan scan could catch a `feature:start` directory between creation and `.git` write | Orphans must be `.git`-less, unregistered, older than 60 s, and have no unmerged same-named branch |

## Round 2 findings and resolutions

| Severity | Finding | Resolution |
| --- | --- | --- |
| Low | Parked `.trash` protection lasted only one run while `worktree prune` dropped the registration, so the next sweep could delete it | Prune is skipped while parked entries exist, and a trash entry is kept while its registered worktree path is still missing; a missing registered directory is cleaned by branch deletion once reachable |
| Low | Non-directory files in `.trash` failed `readdirSync` in `unlinkWorktreeLinks` and were never swept | `removeTrashed` only runs the link pass on directories; a stray-file test covers the trash sweep |

Round 2 verdict: all prior findings addressed; no blocking findings.

## Tests and residual risk

- `npx jest harness/tests/cleanWorktrees.test.ts harness/tests/finishFeature.test.ts harness/tests/sessionStart.test.ts harness/tests/scratch.test.ts --runInBand`: 4 suites, 39 tests passed.
- `npx eslint` on the changed files clean; `npm run lint:specs` and `npm run lint:docs` clean.
- Residual risk: a Windows worktree held as another process's cwd is removed at the next `session:start` / `clean-worktrees --apply`, not during `feature:finish`; this is intentional and logged.
