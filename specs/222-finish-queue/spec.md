# Feature Specification: finish-queue

**Spec**: `222-finish-queue`
**Mockup**: `(manual)`
**Created**: 2026-12-26
**Status**: Implemented (2026-12-25)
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

- **Goal**: Serialise only the finish boundary so coding stays parallel: every `feature:finish` waits in one repo-wide FIFO queue, and `wave:finish` shares that queue end-to-end.
- **Scope**: a new file-backed lifecycle queue under `<git-common-dir>/flow-lifecycle-queue/v1/` (`tickets/`, `owner.lock/`, `quarantine/`); interactive `feature:finish` acquires at entry and releases in `finally` after gate, merge, cost/state commit, post-merge tests, cleanup and push; `wave:finish` holds the same queue across finish, manifest commit and push and passes a random ownership token to its child `finish-feature`; duplicate same-branch+base finishes fail fast; queue position/holder/wait logs; timeout-free, bypass-free, daemon-free and dependency-free.
- **Assumptions / exclusions**: the fact-check confirmed `feature:finish` has no lock, `wave:finish`/`wave:next` use the fail-fast scratch-directory `wave-chain.lock`, and standalone `npm run gate` has no queue; Phase 1 leaves standalone gate queueing and coding/assessment/review serialisation out of scope. The queue is for one local developer machine and the existing Git common directory already spans linked worktrees.
- **Confirmed paraphrase (owner, 2026-12-25)**: Kamran approved “Implement Phase 1 finish queue via Flow spec”, Phase 1 only, with protective card questions and no radical/risky changes. Owner explicitly deferred standalone gate queue to Phase 2 and excluded merged-tree validation, stamp-skip, coverage and other audit fixes from this spec.

## Approaches considered

- **Fail-fast file lock (existing `wave-chain.lock`)**: rejected — plain finishes bypass it and a second finish fails instead of waiting; stale detection treats unreadable metadata as stale, which fails open.
- **OS advisory lock / third-party lock library**: rejected — adds a dependency or platform-specific behaviour (Windows/POSIX differences), cannot express FIFO fair queueing or a shared ticket directory, and is harder to inspect/recover.
- **Queue in each worktree or a scratch directory**: rejected — linked worktrees do not share worktree-local state, and scratch cleanup by `session:start` removes it; the Git common dir is shared by main and linked worktrees and survives worktree cleanup.
- **Single daemon or broker process**: rejected — extra lifecycle, orphan and port/process management; no new dependency and no always-running process.
- **Chosen**: file-backed FIFO queue in `<git-common-dir>/flow-lifecycle-queue/v1/`. Tickets are atomically renamed in; only the oldest live ticket may `mkdir(owner.lock)`; the winner writes `owner.json` with token/PID/branch/base/worktree/command/timestamps and keeps its ticket while running. Liveness is PID-based (no `setInterval` in the owner, so `spawnSync` blocking the event loop is irrelevant), which makes PID reuse fail safe: a reused live PID is treated as a live holder and waits rather than stealing or finishing concurrently. Dead owner/ticket cleanup is an atomic rename into `quarantine/`, so only one reclaimer wins. Token-checked release prevents releasing another owner's lock.

## Problem

Fact-checked on 2026-12-25 against current code: `harness/bin/finish-feature.js` has no lock and runs gate → merge → cost commit → post-merge tests → cleanup → push; `harness/lib/waveRunner.js` has `withQueueLock` using a fail-fast scratch-directory lock (`wave-chain.lock`), not a waiting FIFO queue; `harness/bin/wave-finish.js` only uses that lock and plain finishes bypass it; `harness/bin/gate.js` has no queue. Parallel finishes therefore contend on CPU/RAM, the main checkout/develop, the `node_modules` junction, Playwright port 4321 and stale servers, worktree cleanup and logs, causing slow PC, erratic runs and cross-run gate failures.

## User scenarios

- As a developer starting `npm run feature:finish` in a second worktree while one is already finishing, I see my queue position and the live holder's branch/PID/elapsed time, and my finish starts automatically after the holder releases; I do not retry or kill anything.
- As a developer running two finishes from the same branch+base by mistake, the second fails fast with a clear duplicate message instead of queueing a duplicate.
- As a developer running `wave:finish`, the wave holds the lifecycle queue through the child finish, manifest commit and push; the child finish is recognized as the same owner through the token rather than deadlocking or being rejected as a duplicate.
- As a developer whose previous finish process was killed, the next waiter reclaims the dead owner/ticket atomically after quarantine and continues; a live or corrupt holder is never stolen and instead fails closed/waits.
- As a developer pressing Ctrl-C while waiting, my ticket is removed; while running, the queue is released only after the finish/push work actually stops.
- As the owner upgrading existing worktrees, I finish old branches from the updated main checkout or update pre-fix worktrees so old unqueued code is not left running.

## Requirements

- **FR-001**: Provide a repo-wide FIFO lifecycle queue rooted at `<git-common-dir>/flow-lifecycle-queue/v1/` with `tickets/`, `owner.lock/` and `quarantine/`. The queue path must resolve identically from the main checkout and any linked worktree.
- **FR-002**: `feature:finish` acquires the queue at entry and holds it through gate, merge, cost/state commit, post-merge tests, cleanup and push; it releases in `finally` in all outcomes (success, gate/merge/test/push failure) and preserves CLI flags/exit codes including `--no-push`.
- **FR-003**: `wave:finish` holds the same queue across finish, manifest commit and push; it passes a random ownership token to the child finish process. A child with a matching token reuses the owner's queue hold (no nested ticket/deadlock and no release by the child); a wrong or absent token must not bypass acquisition or duplicate checks.
- **FR-004**: A duplicate finish for the same live branch+base fails fast with a clear message naming the holder; it must not queue behind itself. The same-owner wave child with a matching token is not a duplicate.
- **FR-005**: Perform cheap preflight before enqueue where practical (branch/worktree/dirty/spec/duplicate checks) and rerun authoritative checks inside the lock, including revalidating the base after waiting for another finish.
- **FR-006**: Waiters log queue position, holder branch/PID/elapsed and their own wait elapsed; acquisition logs the wait duration. Logs go to the command's normal stdout/stderr output.
- **FR-007**: No default timeout, no bypass flag/environment variable, no daemon and no new dependency.
- **FR-008**: Queue safety: atomic ticket creation (temp + rename), only the oldest live ticket may attempt ownership; ownership claimed by atomic `mkdir(owner.lock)`; winner writes `owner.json` with token, PID, branch, base, worktree, command and timestamps and keeps its ticket while running for visibility/duplicate detection; a live holder is never stolen from however long the gate takes; dead holder/waiter is reclaimed atomically by rename-to-quarantine with only one reclaimer winning; corrupt metadata with live/unknown PID and unwritable queue directories fail closed; release is token-checked and cannot release another owner's lock; transient Windows `EPERM`/`EBUSY`/`EACCES` errors back off/retry and are never treated as stale or acquired; Ctrl-C while waiting removes the own ticket and while running releases only after finish/push actually stop; liveness must not depend on `setInterval` in the owner process while `spawnSync` blocks the event loop; PID reuse fails safe by waiting rather than allowing concurrent finishes.
- **FR-009**: Add recovery/transition guidance in canonical docs (`harness/README.md`, `harness/docs/WORKFLOW.md`) and an ADR for the queue state/pattern; record residual risk for force-killed orphan descendants; record rollout and first-10-finishes feedback criteria in the spec/plan.

## Clarifications

- Owner (2026-12-25): Phase 1 only; standalone `npm run gate` queue is Phase 2 unless fact-check shows pre-gates are part of the same immediate failure (fact-check shows standalone gate has no queue but the immediate finish boundary is independent of it; no expansion requested). Card questioning stays protective. No radical/risky changes. Owner approved the scope and requested the spec/plan workflow.
- Fact-check correction to the premise: the existing wave-chain lock is the fail-fast scratch-directory `wave-chain.lock` in the main checkout with unreadable-as-stale behaviour; the new queue replaces its use for wave finishing and wave-next so neither bypasses the shared queue.

## Acceptance criteria

- **AC-001** (FR-001, FR-004, FR-006, FR-007, FR-008): Jest unit tests cover FIFO order, live holder not stolen, dead holder reclaimed, corrupt state fails closed, token mismatch cannot release, duplicate branch+base fails fast, same-ms tickets deterministic, main/linked worktree resolve to the same queue dir, logs include queue position/holder/wait/acquisition duration, transient Windows filesystem errors retry via injected fs/sleep, and no default timeout/bypass.
- **AC-002** (FR-001, FR-008): Real-process concurrency test with 3–5 Node child processes contends for the same queue; recorded start/end intervals never overlap, acquisition order is FIFO, and every child completes.
- **AC-003** (FR-002, FR-005): Temp-repo finish integration drives two branches through the queued finish wrapper with a slow fake gate; start/end intervals do not overlap, merges are ordered, `develop` is clean, the second finish revalidates the base after waiting, and gate/merge/post-merge/cleanup/push failures each release the queue.
- **AC-004** (FR-003, FR-008): Failure-injection tests cover killed holder, killed waiter, corrupt owner, unwritable queue/fs failure, wrong wave token, old live owner, same-ms tickets, deterministic Ctrl-C waiter cleanup, and wave child matching/wrong/no-token behaviour.
- **AC-005** (FR-009): Canonical docs and ADR updated; `lint:docs`, `lint:specs`, `lint:adr-catalog` pass; handoff, feedback, review and cost artifacts exist for the spec.
- **AC-006** (FR-001, FR-009): Focused harness tests, `lint:all`, mandatory `flow-review`, and the full `npm run gate` are green and recorded with exact commands/results in this spec's review/evidence; evidence records max concurrency = 1 and FIFO order.

## Out of scope

- Standalone `npm run gate` queue (Phase 2).
- Serialising coding, assessment, review or subagents.
- CI, branch protection, PR process or team governance.
- Changing card questioning.
- Fixing merged-tree validation depth, stamp-skip, coverage or other audit findings in this spec.
- Killing orphaned descendants after a force-kill (recorded as residual risk).
- A daemon, bypass flag/environment variable, default timeout or new dependency.

## Testing

- Layer: Jest harness tests (`harness/tests`), real Node child-process integration and temp-repo integration per `harness/docs/TESTING.md`.
- Proof: focused `npm test -- harness/tests/lifecycleQueue.test.ts harness/tests/lifecycleQueueProcess.test.ts harness/tests/finishQueueIntegration.test.ts harness/tests/wavePush.test.ts harness/tests/waveRunner.test.ts harness/tests/finishFeature.test.ts`; `npm run lint:docs`, `npm run lint:specs`, `npm run lint:adr-catalog`, `npm run lint:all`; mandatory `flow-review`; full `npm run gate`.
- Map AC-001 through AC-006 to these checks and record results in `review.md`/evidence.

## Files

| File | Role |
| --- | --- |
| `specs/222-finish-queue/{spec,plan,tasks,checklist,review}.md` | Feature documentation and evidence |
| `harness/lib/lifecycleQueue.js` | File-backed FIFO queue primitive (new) |
| `harness/lib/finishFeature.js` | Shared finish preflight extracted so cheap preflight runs before enqueue and authoritative checks rerun inside the lock |
| `harness/bin/finish-feature.js` | Acquire queue at entry, async main, release in `finally`, wire signals, preserve CLI/exit codes/`--no-push` |
| `harness/bin/wave-finish.js` | Hold same queue across finish/manifest commit/push, pass ownership token to child |
| `harness/bin/chain-next.js` | Use the same lifecycle queue instead of the old fail-fast wave-chain lock so wave start and finish cannot race |
| `harness/lib/waveRunner.js` | Pass queue token to `finish-feature.js`, remove/replace old fail-fast lock usage, keep CLI behavior |
| `harness/tests` suites | Queue unit, real-process, temp-repo integration, failure injection and wave-token tests |
| `docs/adr/0038-*.md` | ADR for the queue state and cross-cutting pattern |
| `harness/README.md`, `harness/docs/WORKFLOW.md` | Canonical queue/recovery/transition guidance |
| `harness/state/handoffs/*.md`, `harness/state/feedback/*.md`, `specs/222-finish-queue/cost.md`<!-- lint-docs-ignore --> | Session artifacts created before finish |
