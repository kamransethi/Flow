# Review — spec 222 finish-queue

- **Scope**: branch `finish-queue` working tree against base `develop` `2c382275015325e461717efa833fd10db1c6e3a1` (reviewed implementation commit `db161d935ab3cd7bfd731dfd681ae161750b5a45`, plus bounded fix pass).
- **Reviewer**: independent read-only general subagent (bounded ~35 calls); no edits or nested agents.
- **Files inspected**: `harness/lib/lifecycleQueue.js`, `harness/lib/finishFeature.js`, `harness/lib/waveRunner.js`, `harness/bin/finish-feature.js`, `harness/bin/wave-finish.js`, `harness/bin/chain-next.js`, queue/finish tests and helpers, `docs/adr/0038-finish-queue.md`, `harness/README.md`, `harness/docs/WORKFLOW.md`, `specs/222-finish-queue/*`.

## Findings and resolutions

| Severity | Finding                                                                                                                                                                                 | Resolution                                                                                                                                                                       |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| medium   | `harness/lib/waveRunner.js` `withLifecycleQueue` had no SIGINT/SIGTERM abort wiring, so Ctrl-C while `wave:finish`/`wave:next` waits left its ticket until a later dead-ticket reclaim. | Fixed: `withLifecycleQueue` creates an AbortController, installs SIGINT/SIGTERM handlers while waiting (removing its ticket via `QUEUE_ABORTED`) and detaches them in `finally`. |
| medium   | `harness/lib/lifecycleQueue.js` `readOwner` treated a missing `owner.json` as immediately corrupt, racing the winner's atomic `mkdir(owner.lock)` → rename `owner.json` window.         | Fixed: missing `owner.json` retries with backoff before failing closed; still fails closed if the file never appears. Added `retries the mkdir-to-owner.json window` unit test.  |
| low      | `harness/bin/wave-finish.js` resolved the wave id/branch/base before acquiring the queue, so metadata could be stale after a long wait.                                                 | Deferred: manifest is authoritative again inside `runFinish` after the lock; queue metadata is visibility/duplicate preflight only.                                              |
| low      | `waveRunner.defaultFinish` did not pass `--base` to the child finish, so a non-`develop` manifest base would conflict with the parent owner's base metadata/token check.                | Fixed: `defaultFinish` passes `--base <manifest base>` and `runFinish` forwards the manifest base to the child.                                                                  |
| low      | `lifecycleQueue.defaultIsAlive` treated any `process.kill` error other than `EPERM` as dead.                                                                                            | Fixed: only `ESRCH` is dead and `EPERM` is alive; unexpected liveness errors throw and fail closed.                                                                              |
| low      | The internal ownership token env var could be inherited by gate/test descendants.                                                                                                       | Fixed: `finish-feature` deletes `FLOW_LIFECYCLE_QUEUE_TOKEN` after reading it when not injected by a test.                                                                       |

## Tests run

- Focused harness tests: `npm test -- harness/tests/lifecycleQueue.test.ts harness/tests/lifecycleQueueProcess.test.ts harness/tests/finishQueueIntegration.test.ts harness/tests/waveRunner.test.ts harness/tests/wavePush.test.ts harness/tests/finishFeature.test.ts harness/tests/waveCli.test.ts` — see final task/evidence record for pass counts after the fix pass.
- `npm run lint:all` — passed before review; re-run after fixes and before gate.
- Full gate and stamp: recorded after final commit; see `tasks.md`.

## Residual risk

- PID reuse can make the queue wait longer (fail safe; never concurrent finishes); recovery is manual inspection of the recorded PID.
- Force-killing a finish may orphan `npm`/Playwright descendants after the queue releases; Phase 1 does not kill descendants.
- Pre-fix worktrees contain unqueued `finish-feature.js`; update the worktree or finish old branches from the updated main checkout.
- Standalone `npm run gate` queueing is Phase 2 (out of scope).
