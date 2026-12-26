---
id: "0038"
title: "Lifecycle gate and finish queue"
status: active
date: 2026-12-26
amends: ["0019"]
---

# ADR 0038 — Lifecycle gate and finish queue

## Rule

- **Only heavy validation and finish boundaries are serialised.** `npm run gate` (when required steps must run), `npm run feature:finish` and `npm run wave:finish` wait in one repo-wide FIFO queue; coding, assessment, review and subagents stay parallel. `npm run gate` on a clean HEAD whose stamp covers the required levels returns immediately without touching the queue. `wave:next` holds the same queue only for its manifest/start/push critical section, never while the detached agent runs.
- **The queue lives in the Git common dir.** State is `<git-common-dir>/flow-lifecycle-queue/v1/{tickets,owner.lock,quarantine}/`, so the main checkout and every linked worktree share it and `tmp/`/worktree cleanup cannot delete it.
- **Ownership is atomic and token-checked.** Tickets are written temp+rename; only the oldest live ticket may `mkdir(owner.lock)`; the winner writes `owner.json` with token, PID, branch, base, worktree, command and timestamps and keeps its ticket while running. Release checks the token. `wave:finish` passes its random token to the child `finish-feature`, and `finish-feature` passes its acquired token, branch and base programmatically to its internal gate; a matching token/branch/base reuses the hold without a nested ticket or deadlock, and a wrong or missing token never bypasses. Standalone gate never honours `FLOW_LIFECYCLE_QUEUE_TOKEN`, a bypass flag or an environment override.
- **Stamp fast path, recheck inside the queue.** Standalone gate checks the stamp before creating/acquiring queue state; on a miss it acquires with `command: "gate"`, rechecks the stamp inside the queue (skipping steps if the HEAD became stamped while waiting), runs the required levels while holding the queue and releases in `finally` on every outcome. A release failure fails closed.
- **Liveness is PID-based, never event-loop heartbeat.** The owner's event loop blocks in `spawnSync` during gate/tests; dead owners/tickets are reclaimed only by atomic rename into `quarantine/`. A live holder is never stolen from however long the gate runs; a reused live PID fails safe by waiting. Corrupt metadata, unknown PID state and unwritable queue paths fail closed before any step runs.
- **Gate waits; duplicate finishes still fail fast.** A gate queues FIFO behind a finish or another gate on the same branch+base instead of failing as a duplicate; a finish queues behind a gate on the same branch+base. Only duplicate non-gate commands (two finishes for the same live branch+base) fail fast.
- **No timeout, bypass flag, daemon or new dependency.**
- **Old worktrees must not run unqueued gate or finish code.** Update the worktree's harness or run gate/finish from the updated main checkout during the transition.

## Enforcement

`harness/tests/lifecycleQueue.test.ts` (unit, duplicate policy and failure injection), `harness/tests/lifecycleQueueProcess.test.ts` (real-process FIFO and non-overlap), `harness/tests/gate.test.ts` and `harness/tests/gateQueueIntegration.test.ts` (stamp fast path without queue, stamp-miss queueing/recheck/release, real-process gate/FIFO contention, finish→gate token re-entrancy, corrupt/unwritable/wrong-token fail closed, signal cleanup, no env-token bypass), `harness/tests/finishQueueIntegration.test.ts` (temp-repo finish, failures and wave token), `harness/tests/waveRunner.test.ts` and `harness/tests/wavePush.test.ts` cover the queue and wiring. Review checks that no bypass path is added.

## Why

Parallel finishes and standalone gates contended on CPU/RAM, `develop`, the shared `node_modules` junction, Playwright's port and worktree cleanup, producing slow machines and erratic gate failures. The old `tmp/wave-chain.lock` was fail-fast, only wrapped wave commands and treated unreadable metadata as stale, while plain finishes and standalone gates had no lock at all. A waiting FIFO queue in Git's common dir makes gate and finish serialise automatically without penalising stamped HEADs or slowing parallel coding.

## Consequences

- Gate and finish waiters log queue position, holder command/branch/PID/elapsed and their own wait time; acquisition logs wait duration. Duplicate branch+base finishes fail fast; gates never duplicate-fail and wait FIFO.
- A stamped clean HEAD's `npm run gate` is an instant no-queue path even while a finish or gate holds the queue; a stamp that becomes valid while waiting skips steps inside the queue.
- Pre-Phase-2 worktrees still contain old unqueued `gate.js`/`finish-feature.js`; update the worktree or run gate/finish from the updated main checkout during the transition.
- Force-killing a gate/finish can leave orphaned `npm`/Playwright descendants that outlive the released queue lock; descendants are not killed. Recorded as residual risk.
- `npm run gate:release`/`npm run release` keep their own full-suite validation and `flow-release-gate` stamp and do not call `gate.js`; queueing them is an explicit follow-up. `session:start` cleanup, `feature:start` and `clean-worktrees` do not check this queue or the stamp; queueing them is also an explicit follow-up if a direct race is later shown.
- After rollout, record the first 10 queued gate/finish runs' queued count, wait p50/max, holder duration, gate first-pass rate, contention failures, stale reclamations and owner interventions (retired once the queue is steady).

## Alternatives rejected

- Separate gate lock or no queue after the stamp fast path: a gate would still run validation concurrently with a finish/gate.
- Bypass flag or environment token for standalone or internal gate: leaks through descendants and weakens the queue; the validated ownership token is passed programmatically instead.
- Duplicate fail-fast for gates: a gate must wait behind a running finish or gate on the same branch+base, not fail as a duplicate finish.
- Fail-fast file lock: second command fails instead of waiting; stale handling failed open.
- OS/third-party lock library: new dependency, platform branches, no FIFO fairness or visible tickets.
- Queue in each worktree or `tmp/`: not shared across linked worktrees and cleaned by `session:start`.
- Daemon/broker: extra process lifecycle and failure modes for no benefit.
