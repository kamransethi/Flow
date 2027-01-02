# Feature Specification: pending-merge-train

**Spec**: `280-pending-merge-train`
**Mockup**: `(manual)`
**Created**: 2027-01-01
**Status**: Draft
**Workflow**: spec-kit
**Surfaces**: none (internal, repository branch/worktree coordination and merge plan; no product UI)
**Default state**: Not applicable — planning and coordination record; no runtime feature or flag.
**Visual evidence**: none (no UI, repository coordination plan only)
**Distinct from**: `specs/279-review-harness` by tracking and sequencing every branch, worktree, unpushed commit and private-repo merge that is currently outside `origin/develop`, rather than changing review enforcement itself.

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

- **Goal**: Keep one auditable record of everything pending merge or landing on APPSERV, why it is pending, and the ordered plan that lands it without collisions, lost work or stale spec records.
- **Scope**: Flow repository branches, worktrees and dirty artifacts; spec-number collisions and review metadata needed to pass `lint:review`; the `flow-ops-private` control-plane branches (including `session-handoff-reader`, `session-map`, `flow-knowledge-index` and older remotes); the live `/srv/flowctl` drift; the public `flowintel` repository; and the follow-up workstation execution-node fixes (Windows lane launch payload, model default/fallback, private-repo proof verification).
- **Assumptions / exclusions**: This spec records the state validated on 2027-01-01 and the merge plan; it does not itself modify branches or worktrees. `unified-diagram-experience` is owned by an active session (phase 3–5 kickoff) and must not be edited by this train until that session hands off. Spec numbers are reserved in this plan: **280** is this record, **281** is intended for `crlf-lane-hygiene`, **282** for `docs-changelog-overnight`; the actual next free number must be rechecked before each finish. The existing dirty `spec-review.md` files on `develop` are recorded here, not silently committed or discarded.
- **Confirmed paraphrase**: owner asked to store the validated pending-merge inventory and merge plan as a new spec on APPSERV.

## Approaches considered

- **Option 1 (chosen)**: one coordination spec (`280-pending-merge-train`) with a factual inventory in `plan.md`, per-item requirements and acceptance criteria in `spec.md`, and phased unchecked tasks in `tasks.md`; each landing train item keeps its own feature spec, gate, review and finish flow.
- **Option 2**: separate ad-hoc branch notes per item. Rejected: the inventory spans Flow branches, uncommitted worktrees, private control-plane branches and unpushed public commits, and must show collisions and ordering in one place.
- **Option 3**: merge everything immediately in branch order. Rejected: `unified-diagram-experience` is actively changing under another session, `fix-crlf-lane-hygiene` and `docs-changelog-overnight` have spec-number collisions, `file-is-truth-apply-to-note` has uncommitted code and no fresh review metadata, and the control-plane pushes need credentialed machines.

## Problem

Multiple finished or nearly finished changes are outside `origin/develop` while some specs already claim `Implemented` or fixed behavior:

- `origin/fix-crlf-lane-hygiene` (Windows CRLF root fix, lane hygiene) is pushed and previously gate-green but unmerged and carries a colliding spec number 275.
- `unified-diagram-experience` has committed phases 1–2 plus active phase 3–5 work in the worktree; spec 276 is Draft with a `needs-changes` review and a Vega-Lite ownership conflict with spec 233.
- The capability registry commits (`36c0ff20`, `e71cd7a5`) exist only on local pre-rewrite-history branches and are not on `develop`, although FlowIntel depends on the registry.
- `docs-changelog-overnight` holds real documentation fixes still missing from `develop`, with a colliding spec number 274.
- `file-is-truth-apply-to-note` has the implementation only as uncommitted changes in a worktree while `specs/278-file-is-truth-apply-to-note` is marked Implemented on `develop`.
- The assessment session left four `spec-review.md` files unlanded in the dirty main checkout.
- Control-plane work is unpushed or unmerged (`session-map`, `session-handoff-reader`, `flow-knowledge-index`), live `/srv/flowctl` drifts from the repository copy, and `flowintel` has one unpushed commit.

Without a single inventory and ordered train, finishing items will keep colliding on spec numbers, overwrite active work or leave the repo record claiming behavior that `develop` does not contain.

## User scenarios

- As the owner, I want one spec that lists every pending merge/landing item with its branch, worktree, commit state and blocker so I can decide the order without re-auditing the repository.
- As a lane implementer, I want collision-free spec numbers and the required review/gate metadata named for each item so my finish passes the gate first time.
- As the factory operator, I want the private control-plane and public FlowIntel pending commits included so nothing is stranded on APPSERV only.
- As the owner, I want active-session ownership and dirty-tree hazards recorded so no lane overwrites work in progress.

## Requirements

- **FR-001**: Record the Flow repository pending-merge inventory in `plan.md`: every unmerged local/remote branch, worktree with uncommitted work, dirty tracked/untracked artifact, merge state, ahead/behind counts and blocking reason, including `origin/fix-crlf-lane-hygiene`, `unified-diagram-experience`, the capability-registry local branches, `docs-changelog-overnight`, the `file-is-truth-apply-to-note` worktree, the dirty `spec-review.md` files and stale cleanup candidates.
- **FR-002**: Record the private/control-plane pending merge and push inventory in `plan.md`: `flow-ops-private` branches (`session-handoff-reader`, `session-map`, `flow-knowledge-index`, older remotes), the live `/srv/flowctl` drift, the `flowintel` unpushed commit and the follow-up workstation execution-node fixes.
- **FR-003**: Record the spec-number collisions and metadata prerequisites before landing: renumber `crlf-lane-hygiene` (currently 275) and `docs-changelog-overnight` (currently 274), align the worktree spec copy for file-is-truth with `specs/278-file-is-truth-apply-to-note`, and require spec-279 `review.md` metadata blocks with fresh `flow-reviewer` reviews where mandatory paths are touched.
- **FR-004**: Define the ordered merge train: Phase 0 unblock (active-session guard, dirty checkout decision, number reservation), Phase 1 small high-value fixes (CRLF/lane hygiene, file-is-truth, capability registry, docs-changelog), Phase 2 unified diagram after session completion and spec fixes, Phase 3 control-plane push/merge and FlowIntel sync, Phase 4 cleanup and develop record fixes.
- **FR-005**: Record the required verification per item: gate tier/levels from `harness/config/validation.json`, mandatory `flow-reviewer` review artifact with `Base`/`Head`/`Reviewer`/`Model`/`Verdict`, `acceptance:verify` where acceptance surfaces change, `test:visual` where `src/webview/` or `src/shared/` changes, and documentation-tier checks for spec-only changes.
- **FR-006**: Record coordination constraints: the active `unified-diagram-experience` worktree and session are read-only to this train until handoff; finishing is serial; dirty main-checkout files remain untouched unless explicitly dispositioned; pushes from the private repo or credentialed machines use the already-authenticated machine when APPSERV lacks credentials.
- **FR-007**: Keep this spec as the tracking record: tasks stay unchecked while items are pending, status moves from Draft to In progress when the train starts and to Implemented only when every task is checked with evidence; landed items record branch/finish SHAs in `plan.md` or tasks.
- **FR-008**: Include the workstation execution-node follow-up work as a separate post-train item: Windows lane launch payload transported via stdin or file instead of argv, default/`flow-wave` model moved off the exhausted `opencode-go` tier or given fallback, and flowctl proof verification for private-repo branches; each fix needs a regression test.

## Clarifications

- The inventory is a snapshot of 2027-01-01; ahead/behind counts, active sessions and dirty files must be rechecked before each finish.
- The two existing spec-number collisions are resolved on their branches when they are integrated, not by renaming specs already on `develop`.
- Spec 280 is a coordination record; it does not replace each item's own feature spec, plan, review and gate.

## Acceptance criteria

- **AC-001** (FR-001): `plan.md` contains the Flow inventory with every unmerged branch/worktree/dirty artifact, its state and blocker, and the inventory matches `git for-each-ref`, `git worktree list`, `git status` and `git branch --no-merged origin/develop` at the time of writing; verified by owner review and the recorded commands in `plan.md`.
- **AC-002** (FR-002): `plan.md` contains the private/control-plane and `flowintel` inventory including branches, unpushed commits, live drift and follow-up fixes; verified by owner review and `git branch -vv` / `git log origin/main..main` checks recorded in `plan.md`.
- **AC-003** (FR-003): `plan.md` names each colliding or misnumbered spec and its target number (281 `crlf-lane-hygiene`, 282 `docs-changelog-overnight`) and requires fresh spec-279 review metadata; verified by `npm run lint:specs` passing on this folder and the collision check listed in `plan.md`.
- **AC-004** (FR-004): `plan.md` and `tasks.md` contain the four phases in dependency order with Phase 0 before all edits and the active-session guard before any unified-diagram action; verified by task order and `npm run lint:specs`.
- **AC-005** (FR-005): each landing item in `plan.md` names its gate tier/levels, review obligation and acceptance/visual checks; verified by owner review against `harness/config/validation.json` and `lint:review` trigger rules.
- **AC-006** (FR-006): `plan.md` and `tasks.md` record the active-session ownership, serial-finish rule, dirty-file handling and credentialed-machine push rule; verified by owner review.
- **AC-007** (FR-007): this spec is `Draft` with unchecked tasks and its checklist tracks the train; each landed item updates the task and records its finish SHA; verified by `npm run lint:specs` and owner review at each finish.
- **AC-008** (FR-008): `plan.md` lists the three workstation follow-ups with their evidence and required regression tests; verified by owner review and the follow-up task entries.

## Out of scope

- Implementing or merging any branch from this spec without its own feature spec, review and gate.
- Changing `unified-diagram-experience`, `flow-ops-private`, `flowintel` or `/srv/flowctl` in this spec creation pass.
- Resolving product decisions such as the Vega-Lite ownership conflict in spec 276 beyond recording the blocker.
- Publishing releases or deleting remote branches without owner approval.

## Testing

- Layer: documentation-tier verification for this spec; no product code changes.
- Proof: `npm run lint:specs`, `npm run lint:docs`, and owner review of the inventory against the repository state commands recorded in `plan.md`.
- AC-001/AC-002/AC-003/AC-004/AC-005/AC-006/AC-008: review of `specs/280-pending-merge-train/plan.md` plus `git for-each-ref`, `git worktree list`, `git status`, `git branch --no-merged origin/develop`, `git branch -vv` and `git log origin/main..main` checks.
- AC-007: `npm run lint:specs` at creation and after each task update.
- `npm run gate` when the train changes tracked repo files; fail-fast checks `npm run lint:review` and `npm run check:review-model` before dispatching reviewers.

## Files

| File | Role |
| --- | --- |
| `specs/280-pending-merge-train/spec.md` | Inventory requirements, acceptance criteria and scope |
| `specs/280-pending-merge-train/plan.md` | Detailed branch/worktree inventory and phased merge plan |
| `specs/280-pending-merge-train/tasks.md` | Unchecked execution tasks mapped to FR/AC ids |
| `specs/280-pending-merge-train/checklist.md` | Requirements checklist |
