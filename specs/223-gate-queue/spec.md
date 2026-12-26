# Feature Specification: gate-queue

**Spec**: `223-gate-queue`
**Mockup**: `(manual)`
**Created**: 2026-12-26
**Status**: Implemented (2026-12-26)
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

- **Goal**: Serialise Phase 2 standalone `npm run gate` on the same repo-wide FIFO lifecycle queue as finishes while keeping a stamped HEAD instant and queue-free.
- **Scope**: `harness/bin/gate.js` checks the stamp first and returns immediately when it passes; on a stamp miss it acquires the lifecycle queue (`command: "gate"`), rechecks the stamp inside the queue, runs the required steps while holding the queue, and releases in `finally` in every outcome. Internal `finish → gate` reuses the finish owner token (matching token/branch/base only, no reacquire/deadlock, no child release). Waiters log queue position, holder command/branch/PID/elapsed and own wait; acquisition logs wait duration. No bypass flag/env, timeout, daemon or dependency. Tests, docs/ADR and transition/recovery/rollout guidance are included.
- **Fact-check (2026-12-26 against `develop` at `bd49485`)**: standalone `harness/bin/gate.js` has no queue (`gatePassed` fast path then `runGate` directly); `finish-feature.js` already holds the lifecycle queue and calls `harness/bin/gate.js` synchronously via `finishFeature`'s gate callback without passing its token, and deletes `FLOW_LIFECYCLE_QUEUE_TOKEN` from the environment; `wave:finish` passes its token to the `finish-feature` child, and `lifecycleQueue.acquire` returns an `alreadyOwner` handle only for a matching live token with matching branch/base; stamp checks require clean HEAD, matching HEAD/platform and all required steps ok. `gate:release` is a separate npm script (lint/build/Jest/full Playwright/full E2E) with its own `flow-release-gate` stamp in `scripts/release.mjs`/pre-push; it does not call `gate.js` or write the gate stamp, so it is recorded as a follow-up rather than mixed into stamp-gate semantics. `session:start` cleanup (`planCleanup`/`applyCleanup`) only removes merged, clean, unlocked worktrees with own commits; `feature:start` creates worktrees that stay unmerged/ownCommits 0 and has a 60s orphan guard; neither holds or checks the queue and neither races the gate stamp, so queueing them is recorded as a follow-up. Local commits `bd49485`, `5b3e285`, `ed6c696` (three ahead of `origin/develop`, unrelated docs samples) are preserved and not rewritten.
- **Assumptions / exclusions**: one local developer machine; the existing Git common dir queue from ADR 0038 is reused unchanged in layout and dead/live/reclaim/fail-closed rules. Standalone gate uses the worktree's current branch (fallback `detached`) and `base` (`develop` by default). A gate never fails fast as a duplicate of a finish or another gate: it queues and waits; finish-like duplicates keep their existing fail-fast rule.
- **Confirmed paraphrase (owner, 2026-12-26)**: Kamran approved Phase 2 standalone gate queue within the scope below; Pepper answers routine plan/card questions within this approved scope. Show the plan for approval before editing harness/production code. `gate:release`/`release` and session:start/feature:start/clean-worktrees queueing are flagged explicitly in this spec as follow-ups from fact-check. Finish Phase 2 alone; nothing is discarded or rewritten.

## Approaches considered

- **Separate gate lock or no lock after fast path**: rejected — a gate on another branch could run full validation while a finish/gate holds the lifecycle queue, defeating serialisation of CPU/RAM/Playwright/`node_modules`.
- **Finish-only bypass flag or env var for internal gate**: rejected — violates the no-bypass rule and can leak through descendants. Reuse the existing ownership token validated against `owner.json` via `lifecycleQueue.acquire` (`alreadyOwner` only for matching token + branch/base), passed programmatically from `finish-feature`.
- **Synchronous token/lockHeld check duplicated inside gate to keep `finishFeature` synchronous**: rejected — duplicates owner validation and risks drift; the ripple to make `gate`/`finishFeature` async is small and exercises the same queue code path for internal gate.
- **Gate fails fast on duplicate branch+base like finish**: rejected — a gate must wait behind a running finish or another gate on the same branch+base, not fail as a duplicate finish; only non-gate commands keep duplicate fail-fast.
- **Chosen**: async `gate(worktree, opts)`: stamp fast path before creating/acquiring queue; on miss acquire the shared lifecycle queue with `command: "gate"`, branch/base/worktree and optional internal token; recheck the stamp inside the queue (recomputing required levels), run the steps while holding the queue, and release in `finally`. `finishFeature` awaits `gate`; `finish-feature` passes its acquired handle token/branch/base programmatically to the default gate so internal finish→gate reuses the hold. `lifecycleQueue` wait logs include the holder command and exempt gate from duplicate fail-fast.

## Problem

Fact-checked 2026-12-26: standalone `npm run gate` checks the stamp and, on a miss, runs all required validation levels immediately with no queue. A standalone gate can therefore run full Jest/Playwright/E2E concurrently with `feature:finish`, `wave:finish`, `wave:next` or another gate, contending for the machine, Playwright ports, `node_modules` and logs, and producing cross-run failures. Phase 1 serialised only finish/wave boundaries; it explicitly deferred standalone gate queueing to Phase 2. Simply wrapping gate in the queue must not penalise stamp-passing HEADs, must not deadlock the finish→gate internal call, must not let a wrong token bypass the queue, and must preserve gate tiers, output, exit codes and stamp semantics.

## User scenarios

- As a developer running `npm run gate` on a HEAD that already has a valid gate stamp, it returns immediately with the existing "already passed" message without taking or touching the queue, even while a finish or another gate holds it.
- As a developer running `npm run gate` on an unstamped HEAD while a finish holds the queue, I see the gate wait in FIFO order with holder command/branch/PID/elapsed and my wait, then it acquires, rechecks the stamp (skipping steps if another run stamped the HEAD while I waited), runs the required levels while holding the queue, and releases it on success or failure.
- As a developer running `feature:finish` (or `wave:finish` via its child), the finish already holds the queue; its internal gate reuses the hold through the matching owner token, does not create a nested ticket or deadlock, and never lets a wrong or missing token bypass; the finish still owns release.
- As a developer pressing Ctrl-C while a gate waits, its ticket is removed and it exits 130/143; if killed while running, the queue releases in `finally` only after the step work stops, and the next waiter reclaims a dead owner/ticket as before.
- As a developer using corrupted/unwritable queue state with a wrong token, gate fails closed with no step run and no unlocked proceed.
- As the owner upgrading existing worktrees, old worktrees still hold old unqueued gate/finish code; update the worktree or run gate/finish from the updated main checkout.
- As the owner rolling out the change, the first 10 queued gate/finish runs record queued count, wait p50/max, holder duration, gate first-pass rate, contention failures, stale reclamations and owner interventions.

## Requirements

- **FR-001**: Standalone `npm run gate` checks the stamp first without creating/acquiring the queue; if it passes, it returns immediately with exit 0 and the existing "gate: already passed on this HEAD." output. `--check` stays a stamp-only check.
- **FR-002**: On a stamp miss, standalone gate acquires the same repo-wide FIFO lifecycle queue from ADR 0038 (`<git-common-dir>/flow-lifecycle-queue/v1/`) used by finish, with `command: "gate"`, the worktree, its current branch (fallback `detached`) and base (`develop` default), before running any step.
- **FR-003**: After acquisition, gate rechecks the stamp inside the queue (recomputing required levels for the worktree/base); if it now passes, steps are skipped and it returns success with the stamp-passed output. Otherwise it runs the required levels while holding the queue, preserves tier/step order/logs/exit codes and stamps as before, and releases the queue in `finally` on success, failure, error or interrupt; a release failure fails closed (non-zero) after reporting it.
- **FR-004**: Internal `finish → gate` must not reacquire or deadlock: `finish-feature` passes its acquired ownership token, branch and base programmatically to the default gate; gate reuses the existing `lifecycleQueue.acquire` token validation (`alreadyOwner` only when the live owner token, branch and base match) without taking a ticket or releasing the hold. Wrong or missing token must not bypass (fails closed via duplicate/error or waits normally); the wave:finish→finish-feature token path and `FLOW_LIFECYCLE_QUEUE_TOKEN` deletion from descendants stay intact.
- **FR-005**: Gate never fails fast as a duplicate of a finish or another gate for the same branch+base; it queues FIFO and waits behind them. Finish-like commands keep their existing duplicate fail-fast behaviour; a finish queues behind a gate on the same branch+base instead of falsely failing as a duplicate finish.
- **FR-006**: Waiters log queue position, holder command/branch/PID/elapsed time and their own wait; acquisition logs the wait duration. Gate uses a `gate-queue:` log prefix and finish keeps `finish-queue:`; CLI, exit codes (0 pass, 1 failure, 130/143 interrupt), gate tiers and step output remain as close as possible.
- **FR-007**: No bypass flag/environment variable for standalone gate (environment token is not honoured by standalone gate), no default timeout, no daemon and no new dependency. Live holders are never stolen; dead holder/ticket reclaim quarantine rules are unchanged; corrupt metadata, unknown PID and unwritable queue paths fail closed before any step runs; Ctrl-C/SIGINT/SIGTERM while waiting removes the own ticket and exits 130/143, and while running releases after the step work stops.
- **FR-008**: Tests at the harness layer cover stamp-pass no queue (including while another holder holds the queue), stamp-miss queueing, recheck inside the queue skipping when the stamp becomes valid, FIFO contention with finish holders and gates with max concurrency 1 and all runs completing, finish→gate no deadlock with matching token and wrong token no bypass, failure/release and signal cleanup, logs, docs/transition and no bypass. Run focused harness tests, `lint:all`, mandatory `flow-review`, and full `npm run gate`; record exact commands/results and concurrency evidence in `review.md`.
- **FR-009**: Update canonical docs/ADR (`harness/README.md`, `harness/docs/WORKFLOW.md`, `harness/HARNESS.md` if it describes the lifecycle, ADR 0038 via generator if catalog changes) with gate queue behaviour, recovery, transition for old worktrees, rollout/first-10 metrics, and explicit follow-up notes for `gate:release`/`release` and `session:start` cleanup/`feature:start`/`clean-worktrees` queueing. Write handoff and feedback fragments and the finish-generated `cost.md`.

## Clarifications

- Owner (2026-12-26): Phase 2 scope approved as above; fact-check confirmed standalone gate has no queue and stamp fast path is safe to keep queue-free; `gate:release` is a separate release-gate script/stamp and session:start cleanup does not directly race gate/finish, so both are recorded as follow-ups instead of expanded scope. Card questioning stays protective; no radical/risky changes; Phase 2 lands alone.
- Queue duplicate rule clarified: duplicate fail-fast protects finishes; gate waits FIFO behind any same-branch+base holder, and finish waits behind a gate holder.

## Acceptance criteria

- **AC-001** (FR-001): Unit test with injected queue proves stamp-pass never calls acquire and returns existing output; real-process test proves a stamped worktree gate exits 0 immediately with no ticket created while another process holds the queue.
- **AC-002** (FR-002, FR-003): Tests prove stamp-miss acquires queue with `command: "gate"`, branch/base/worktree; a gate waiting while the stamp becomes valid rechecks inside the queue and skips steps; step failure releases the queue and removes owner/tickets; release failure returns failure.
- **AC-003** (FR-004): Real temp-repo `finish-feature` run with the real gate proves finish→gate completes without nested ticket/deadlock and keeps the same owner token; wrong/missing token cannot bypass; wave token matching/wrong/no-token regressions pass.
- **AC-004** (FR-005, FR-008): Real-process concurrency test with a finish holder and gate children (and/or gates) records FIFO acquisition, non-overlapping intervals and max concurrency = 1, all exit 0; two gates on the same branch wait FIFO; duplicate finish fail-fast remains.
- **AC-005** (FR-006): Queue log test expects `waiting at position N: holder <command> <branch> (pid X) for ...; waited ...`, acquisition logs wait duration, and gate stdout includes `gate-queue:` lines.
- **AC-006** (FR-007): Failure-injection tests cover corrupt owner, unknown PID, unwritable queue, wrong token (no step runs), killed/dead holder and waiter reclaim, deterministic SIGINT/abort waiting cleanup, no env-token bypass, and no bypass flag/timeout/dependency.
- **AC-007** (FR-008): Focused harness tests (`gate`, `lifecycleQueue`, `lifecycleQueueProcess`, `finishQueueIntegration`, `finishFeature`, `waveRunner`, `wavePush`, `waveCli`) pass and evidence is recorded; `lint:all`, mandatory `flow-review`, and full `npm run gate` are green on the committed HEAD.
- **AC-008** (FR-009): `lint:docs`, `lint:specs`, `lint:adr-catalog` pass; ADR/docs/transition/recovery/rollout/follow-ups updated; review.md, handoff/feedback fragments and cost.md exist; finish Phase 2 alone with local commits preserved.

## Out of scope

- Queueing `npm run gate:release` or `npm run release` (fact-check: separate script and `flow-release-gate` stamp, not the stamp-gated `gate.js` path; record as follow-up in the spec/ADR/docs).
- Queueing `session:start` cleanup, `feature:start` or `clean-worktrees` (fact-check: no direct gate/finish stamp race; cleanup only touches merged/clean worktrees and start has its own guards; record as follow-up).
- Serialising coding, assessment, review or subagents.
- CI, branch protection, PR process or team governance.
- Changing card questioning.
- Fixing merged-tree validation depth, stamp-skip, coverage or other audit findings.
- Killing orphaned descendants after a force-kill (Phase 1 residual risk).
- Model/spending changes, a daemon, bypass flag/environment variable, default timeout or new dependency.

## Testing

- Layer: Jest harness tests (`harness/tests`) with temp git repos, real child processes and failure injection per `harness/docs/TESTING.md`.
- Proof: `npm test -- harness/tests/gate.test.ts harness/tests/gateQueueIntegration.test.ts harness/tests/lifecycleQueue.test.ts harness/tests/lifecycleQueueProcess.test.ts harness/tests/finishQueueIntegration.test.ts harness/tests/finishFeature.test.ts harness/tests/waveRunner.test.ts harness/tests/wavePush.test.ts harness/tests/waveCli.test.ts`; `npm run lint:docs`, `npm run lint:specs`, `npm run lint:adr-catalog`; `npm run lint:all`; mandatory `flow-review`; full `npm run gate`.
- Map AC-001 through AC-008 to these tests/evidence in `review.md`.

## Files

| File | Role |
| --- | --- |
| `specs/223-gate-queue/{spec,plan,tasks,checklist,review}.md` | Feature documentation and evidence |
| `harness/bin/gate.js` | Stamp fast path without queue, async queued run with recheck and finally release, preserve CLI/exit codes/output |
| `harness/lib/lifecycleQueue.js` | Holder command in wait logs; gate-specific duplicate policy (finish fail-fast unchanged); token/owner rules unchanged |
| `harness/bin/finish-feature.js` | Pass handle token/branch/base programmatically to default gate; await async finishFeature |
| `harness/lib/finishFeature.js` | Await gate callback |
| `harness/lib/waveRunner.js` | Adjust for async finishFeature if needed; wave token path preserved |
| `harness/tests/gate.test.ts`, `harness/tests/gateQueueIntegration.test.ts`, `harness/tests/helpers/*`, affected harness tests | Unit, integration, real-process concurrency, finish→gate reentrancy and failure-injection tests |
| `docs/adr/0038-*.md`, `harness/README.md`, `harness/docs/WORKFLOW.md`, `harness/HARNESS.md` | Canonical queue/recovery/transition/follow-up guidance |
| `harness/state/handoffs/*.md`, `harness/state/feedback/*.md`, `specs/223-gate-queue/cost.md`<!-- lint-docs-ignore --> | Session artifacts created before finish |
