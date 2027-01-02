# Tasks: pending-merge-train

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 0: Unblock

- [ ] T001 Record and recheck the snapshot: `git status --short --branch`, `git for-each-ref`, `git worktree list`, `git branch -r --no-merged origin/develop`, `git branch -vv` and private-repo/`flowintel` branch checks before starting the train (FR-001, FR-002, AC-001, AC-002)
- [ ] T002 Keep the active `unified-diagram-experience` worktree read-only while session `ses_d2bec5ad5ffdimEjcuNo1W6B8o` runs; wait for its handoff or owner stop before any edit there (FR-006, AC-006)
- [ ] T003 Decide and execute the disposition of the four dirty `spec-review.md` files on `develop` (commit as spec-review records or discard explicitly); leave the main checkout clean (FR-001, FR-006, AC-001, AC-006)
- [ ] T004 Recheck free spec numbers and reserve **281** for `crlf-lane-hygiene` and **282** for `docs-changelog-overnight` before either finish (FR-003, FR-004, AC-003, AC-004)

## Phase 1: Small high-value landings

- [ ] T005 Land `origin/fix-crlf-lane-hygiene` as spec 281: rebase onto fresh develop, rename the spec folder/references, refresh `review.md` to the spec-279 metadata block with a fresh `flow-reviewer` run, run the required gate and finish; record the finish SHA (FR-003, FR-004, FR-005, AC-003, AC-004, AC-005)
- [ ] T006 Land `file-is-truth-apply-to-note` as spec 278: recover the uncommitted worktree diff onto a fresh branch, keep develop's `specs/278-file-is-truth-apply-to-note`, drop the duplicate old spec copy, align branch note/handoff, refresh review metadata, rerun `acceptance:verify` for specs 188/201/215 and full user-visible gate including `test:visual`, finish and record the SHA (FR-003, FR-004, FR-005, AC-003, AC-004, AC-005)
- [ ] T007 Land the capability registry: cherry-pick `36c0ff20` and `e71cd7a5` onto a fresh branch, run full gate with `lint:capability-registry` and harness tests, obtain fresh `flow-reviewer` metadata, finish and delete `knowledge-index-harness` (FR-001, FR-004, FR-005, AC-001, AC-004, AC-005)
- [ ] T008 Land `docs-changelog-overnight` as spec 282: cherry-pick `ac55d647`, rename the spec folder/references, verify doc edits against current develop, run docs/test gate and fresh review for changed test/harness paths, finish and record the SHA (FR-003, FR-004, FR-005, AC-003, AC-004, AC-005)

## Phase 2: Unified diagram feature

- [ ] T009 After the active session handoff, assess `unified-diagram-experience` WIP; resolve spec 276 review findings including Vega-Lite ownership with spec 233, legacy-symbol scan scope and Surfaces; land only coherent completed phases or park the branch with a handoff (FR-001, FR-004, FR-005, FR-006, AC-001, AC-004, AC-005, AC-006)
- [ ] T010 Complete `unified-diagram-experience` verification: integrate fresh develop, fresh `flow-reviewer` metadata, full gate, acceptance/visual evidence, finish and record branch/finish SHAs (FR-004, FR-005, AC-004, AC-005)

## Phase 3: Control plane and FlowIntel

- [ ] T011 Push `session-map` from a credentialed machine and merge `session-handoff-reader` + `session-map` into `flow-ops-private` `main`; verify `main` contains both commits (FR-002, FR-006, AC-002, AC-006)
- [ ] T012 Reconcile live `/srv/flowctl` drift into the repo (`sessions.py`, `test_flowctl.py`, `desired.json`), verify repo/live parity and record evidence (FR-002, AC-002)
- [ ] T013 Triage `origin/delegation-verification` and `origin/spec003-speculative-gates`: merge unique still-needed commits into `main` or close the branches with a note (FR-002, AC-002)
- [ ] T014 Resolve `flow-ops-private` checkout hygiene: push `89660ec`, decide dirty `reports/gate-nightly.json` and untracked `verdict_flow.md`, keep FlowIntel branch separate from `main`, and push `flowintel` `755f9ef` (FR-002, AC-002) <!-- lint-docs-ignore -->
- [ ] T015 Branch and implement the workstation execution-node follow-ups: Windows lane launch payload over stdin/temp file with a long-prompt test, default/`flow-wave` model moved off exhausted `opencode-go` or given fallback, and private-repo proof verification with tests (FR-008, AC-008)

## Phase 4: Cleanup and record fixes

- [ ] T016 Delete stale worktrees/branches (`comment-slash-residue`, historical merged `spec-275-file-is-truth-apply-to-note`, detached RC worktrees) and optionally prune merged remote branches after verifying no unique work remains (FR-001, AC-001)
- [ ] T017 Fix develop record gaps: check off `specs/279-review-harness/checklist.md` and update its gate evidence HEAD, fix stale test paths in `specs/275-diagram-save-host-apply/spec.md`, and align spec 278 status/evidence with landed code (FR-007, AC-007)
- [ ] T018 Update this spec after each landing: check completed tasks, record finish SHAs in `plan.md` or tasks, set status to In progress when the train starts and Implemented only when every task is checked (FR-007, AC-007)
