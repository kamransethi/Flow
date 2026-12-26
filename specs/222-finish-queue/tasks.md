# Tasks: finish-queue

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Queue primitive (slice 1)

- [x] T001 Add `harness/lib/lifecycleQueue.js` with queue dir resolution, atomic ticket creation, oldest-live ownership, `mkdir(owner.lock)` + `owner.json`, quarantine reclamation, fail-closed corrupt/unwritable handling, token-checked release, PID liveness, Windows transient retries, logging and injectable clock/PID/sleep/fs (FR-001, FR-004, FR-006, FR-008)
- [x] T002 Write `harness/tests/lifecycleQueue.test.ts` covering FIFO, live holder not stolen, dead holder reclaimed, corrupt state fails closed, token mismatch release refusal, duplicate branch+base, queue dir same from main/linked worktree, logs, same-ms tickets, transient EPERM/EBUSY/EACCES retry, no timeout/bypass (FR-001, FR-004, FR-006, FR-007, FR-008, AC-001)

## Phase 2: Interactive finish wiring (slice 2)

- [x] T003 Extract shared `preflightFinish` in `harness/lib/finishFeature.js` and use it before enqueue and authoritatively inside the lock (FR-005)
- [x] T004 Make `harness/bin/finish-feature.js` async: preflight, acquire before finish body, release in `finally`, preserve CLI/exit codes/`--no-push`, signal cleanup (FR-002, FR-005, FR-008)
- [x] T005 Add real-process concurrency test (3–5 Node children, non-overlapping intervals, FIFO, all complete) and temp-repo finish integration with slow fake gate, base revalidation, clean develop and failure release (FR-002, FR-005, AC-002, AC-003)

## Phase 3: Wave re-entrancy and failure injection (slice 3)

- [x] T006 Wire `harness/bin/wave-finish.js`/`harness/lib/waveRunner.js` to the same queue across finish+manifest+push, pass random token to child, validate matching/wrong/no-token; migrate `chain-next.js` to the same queue (FR-003, FR-004, AC-004)
- [x] T007 Add failure-injection tests: killed holder, killed waiter, corrupt owner, unwritable queue/fs, wrong wave token, old live owner, same-ms tickets, deterministic Ctrl-C waiter cleanup (FR-003, FR-008, AC-004)

## Phase 4: Docs, review, gate and finish (slices 4–5)

- [x] T008 Update canonical docs (`harness/README.md`, `harness/docs/WORKFLOW.md`) with queue behavior, recovery, transition from pre-fix worktrees, rollout and first-10-finishes feedback metrics; add ADR 0038 via generator (FR-009, AC-005)
- [x] T009 Run focused harness tests and `npm run lint:all`, fix failures (FR-001, AC-006)
- [x] T010 Run mandatory `flow-review`, resolve findings and record `review.md` (FR-001, AC-006)
- [x] T011 Run full `npm run gate`, record exact commands/results and max-concurrency=1 / FIFO evidence in spec/review (FR-001, AC-006)
- [x] T012 Add handoff/feedback fragments, commit, finish via queued `feature:finish` (alone), verify develop clean and pushed (FR-009, AC-005, AC-006)
