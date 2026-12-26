# Implementation Plan: finish-queue

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-26

## Approach

One shared queue primitive owns all lifecycle serialization; no feature logic is rewritten beyond the finish boundary.

1. **`harness/lib/lifecycleQueue.js`** (new, ~250 lines):
   - Layout: `<git-common-dir>/flow-lifecycle-queue/v1/{tickets,owner.lock,quarantine}`; `resolveQueueDir(start)` resolves the absolute common dir so main and linked worktrees share it.
   - Acquire loop: atomic ticket (write temp + rename), deterministic sort by `createdAt`/filename (random tie-break for same-ms), reject duplicate live branch+base, reclaim dead owner/tickets by atomic rename into `quarantine/`, and when oldest live ticket attempt `mkdir(owner.lock)` then atomically write `owner.json` (token/PID/branch/base/worktree/command/`createdAt`/`startedAt`). Live owner is never stolen; corrupt owner metadata, unknown PID, and unwritable queue fail closed. Liveness is PID-based (`process.kill(pid, 0)`), no owner-process interval so `spawnSync` cannot make it look dead. Windows `EPERM`/`EBUSY`/`EACCES` retry with backoff but never count as stale/acquired.
   - Release: verify token in `owner.json` (constant identity check), remove own ticket and owner dir, retry transient Windows errors; mismatch throws and leaves owner intact.
   - Re-entrancy: `acquire({ token })` returns an `alreadyOwner` handle when the token matches the owner record and branch/base match; child must not release. Signal handling: while waiting, SIGINT/SIGTERM removes own ticket and exits 130; while running, set an interrupted flag and release only after synchronous finish/push completes.
   - Logging: wait ticks print position, holder branch/PID/elapsed and own wait time; acquisition logs total wait.
2. **`harness/lib/finishFeature.js`**: extract `preflightFinish` (worktree/dirty/base/spec checks) and call it from both the bin preflight and `finishFeature` (authoritative rerun inside the lock). No behavior change to merge/record/test/cleanup.
3. **`harness/bin/finish-feature.js`**: `main` becomes async; cheap preflight → queue acquire (with optional matching token from the parent) → finishFeature + afterFinish inside try → release in finally. Preserve `--no-push`, exit codes, push failure handling and leave-worktree hint.
4. **`harness/bin/wave-finish.js` + `harness/lib/waveRunner.js`**: replace `withQueueLock` with lifecycle queue for `wave:finish` (hold across finish + manifest update + push), pass the random queue token to the child `finish-feature` via internal env `FLOW_LIFECYCLE_QUEUE_TOKEN` (matching token only); child validates owner token+branch+base. Migrate `chain-next.js` to the same queue so `wave:next` cannot bypass/race it. Keep injected deps for tests.
5. **Docs/ADR**: update `harness/README.md` and `WORKFLOW.md` (queue behavior, recovery by quarantine/manual inspect, transition: finish old branches from updated main checkout or update old worktrees; rollout alone; first-10-finishes feedback metrics); add ADR 0038 via `npm run adr:new`.
6. **Tests first**: `harness/tests/lifecycleQueue.test.ts` unit/failure cases; real-process FIFO/non-overlap test; temp-repo finish integration (two branches, slow fake gate, failure releases); wave token matching/wrong/no-token tests; update `waveRunner`/`wavePush`/`finishFeature` tests for the new queue API.

## Architecture and contracts

- Harness-only change (`harness/` + docs/ADR/spec). No extension host/webview imports, no new dependency, no message contract change.
- Persistent state lives in Git's common dir (ignored by `git status`, shared across worktrees), so scratch-directory cleanup and worktree removal cannot delete it.
- `owner.json`/ticket JSON are plain files with explicit schema validation; corrupt/unknown PID fails closed with a recovery message.
- Queue primitive is dependency-injected (`now`, `pid`, `sleep`, `isAlive`, `fs` ops) for deterministic unit/failure tests.

## Files and layers

- New: `harness/lib/lifecycleQueue.js`, queue/integration tests, ADR 0038, handoff/feedback fragments.
- Changed: `harness/bin/finish-feature.js`, `harness/bin/wave-finish.js`, `harness/bin/chain-next.js`, `harness/lib/waveRunner.js`, `harness/lib/finishFeature.js`, `harness/README.md`, `harness/docs/WORKFLOW.md`, `specs/222-finish-queue/{spec,plan,tasks,checklist,review}.md`, and the finish-generated `cost.md` row in the same spec. <!-- lint-docs-ignore -->
- Test layer: Jest harness tests + real child-process + temp-repo integration; no Playwright/VS Code E2E needed for harness-only logic, but full gate still required.

## Risks and out of scope

- PID reuse can make the queue wait longer (fail safe, never concurrent finishes); recovery is to inspect the recorded PID/process or clear via quarantine when confirmed unrelated.
- Force-killing a finish may orphan child processes (npm/Playwright) that outlive the released queue; descendants are not killed in Phase 1 — residual risk documented.
- Old pre-fix worktrees still contain unqueued `finish-feature.js`; transition guidance requires finishing from an updated checkout or updating the worktree first.
- Standalone `npm run gate` (Phase 2), coding/review serialism, CI/PR/team process, and audit fixes remain out of scope.
