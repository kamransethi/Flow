---
id: "0038"
title: "Finish queue"
status: active
date: 2026-12-26
amends: ["0019"]
---

# ADR 0038 — Finish queue

## Rule

- **Only the finish boundary is serialised.** `npm run feature:finish` and `npm run wave:finish` wait in one repo-wide FIFO queue; coding, assessment, review and subagents stay parallel. `wave:next` holds the same queue only for its manifest/start/push critical section, never while the detached agent runs.
- **The queue lives in the Git common dir.** State is `<git-common-dir>/flow-lifecycle-queue/v1/{tickets,owner.lock,quarantine}/`, so the main checkout and every linked worktree share it and `tmp/`/worktree cleanup cannot delete it.
- **Ownership is atomic and token-checked.** Tickets are written temp+rename; only the oldest live ticket may `mkdir(owner.lock)`; the winner writes `owner.json` with token, PID, branch, base, worktree, command and timestamps and keeps its ticket while running. Release checks the token. `wave:finish` passes its random token to the child `finish-feature`; a matching token reuses the hold, a wrong or missing token never bypasses.
- **Liveness is PID-based, never event-loop heartbeat.** The owner's event loop blocks in `spawnSync` during gate/tests; dead owners/tickets are reclaimed only by atomic rename into `quarantine/`. A live holder is never stolen from however long the gate runs; a reused live PID fails safe by waiting. Corrupt metadata, unknown PID state and unwritable queue paths fail closed.
- **No timeout, bypass flag, daemon or new dependency.**
- **Old worktrees must not finish unqueued.** Finish pre-fix branches from an updated main checkout or update the old worktree's harness first.

## Enforcement

`harness/tests/lifecycleQueue.test.ts` (unit and failure injection), `harness/tests/lifecycleQueueProcess.test.ts` (real-process FIFO and non-overlap), `harness/tests/finishQueueIntegration.test.ts` (temp-repo finish, failures and wave token), `harness/tests/waveRunner.test.ts` and `harness/tests/wavePush.test.ts` cover the queue and wiring. Review checks that no bypass path is added.

## Why

Parallel finishes contended on CPU/RAM, `develop`, the shared `node_modules` junction, Playwright's port and worktree cleanup, producing slow machines and erratic gate failures. The old `tmp/wave-chain.lock` was fail-fast, only wrapped wave commands and treated unreadable metadata as stale, while plain finishes had no lock at all. A waiting FIFO queue in Git's common dir makes finishes serialise automatically without slowing parallel coding.

## Consequences

- Two finishes wait in order and log queue position, holder branch/PID/elapsed and their own wait time; duplicate branch+base finishes fail fast.
- Pre-fix worktrees still contain unqueued `finish-feature.js`; they must be updated or finished from the updated main checkout during the transition.
- Force-killing a finish can leave orphaned `npm`/Playwright descendants that outlive the released queue lock; Phase 1 does not kill descendants. Recorded as residual risk.
- Standalone `npm run gate` queueing remains Phase 2.
- First 10 finishes after rollout record queued count, wait p50/max, holder duration, gate first-pass rate, contention failures, stale reclamations and owner interventions (retired once the queue is steady).

## Alternatives rejected

- Fail-fast file lock: second finish fails instead of waiting; stale handling failed open.
- OS/third-party lock library: new dependency, platform branches, no FIFO fairness or visible tickets.
- Queue in each worktree or `tmp/`: not shared across linked worktrees and cleaned by `session:start`.
- Daemon/broker: extra process lifecycle and failure modes for no Phase 1 benefit.
