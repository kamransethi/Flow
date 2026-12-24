# Feature Specification: phase-chain

**Spec**: `200-phase-chain`
**Mockup**: `(manual)`
**Created**: 2026-12-22
**Status**: Implemented (2026-12-22)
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

<!-- Fill before implementation: record the goal, scope, assumptions/exclusions and the owner's confirmed paraphrase. -->

- **Goal**: multi-phase specs run as a chained, unattended sequence of fresh headless sessions — each phase implements, reviews, gates, merges and hands the baton to the next phase automatically, and control returns to the owner only on failure, a blocker, or completion. No agent ever ends a phase with "next phase, fresh session" while unchecked tasks remain.
- **Scope**: (1) a wave manifest entry with a `tasks` id list becomes a **spec phase** executed by the existing wave chain (`wave:next` creates the worktree and launches the fresh `opencode run`; `wave:finish` merges and auto-starts the next entry); (2) the `flow-wave` agent gains phase rules (only the listed tasks; spec status only on the last phase; one bounded `flow-review` reviewer allowed; the final phase's develop-side tail runs from the main checkout); (3) the "one session per phase" rule is rewritten from "stop and hand off to the owner" to "the chain hands off"; (4) spec 198 Phases B–D are enqueued as pending entries; (5) after build and gate, the chain is started with `npm run wave:next`.
- **Assumptions / exclusions**: the wave runner's state machine, lock, statuses and failure handling are reused unchanged; `flow-wave.md`'s permission denies (push, `feature:finish`, `wave:next`, manifest edits) keep applying to phases; excluded: `phase:next`/`phase:finish` script aliases (the same `wave:next`/`wave:finish` commands serve both), any runner state-machine change, editing spec 198's task content, adopting an outside orchestration framework, any new ADR (ADR 0019's wave chain is extended, not replaced).
- **Confirmed paraphrase**: owner picked "Phase chain + rule fix" from card options on 2026-12-22 ("Generalize the wave chain into a spec-phase queue … reword the one-session-per-phase rule, and enqueue spec 198 Phases B-D") and will hand the approved spec to a DeepSeek build session.

## Approaches considered

<!-- Record alternatives and the chosen approach; for a trivial change, note why no alternative was needed. -->

- **Option 1** (chosen): an optional `tasks: string[]` on a `harness/config/waves.json` entry. The queue, lock, worktree creation, detached `opencode run`, auto-next and stop-on-failure all exist and are tested (`harness/lib/waveQueue.js`, `harness/lib/waveRunner.js`, `harness/tests/wave*.test.ts`); a phase is a wave restricted to task ids. Smallest diff, no second runner.
- **Option 2**: an in-session orchestrator that dispatches one fresh subagent per phase. Rejected: long gates inside ~40-call-budget subagents, the parent's permission surface leaks into phases, and a dead parent loses the queue. It re-implements what the detached runner already does.
- **Option 3**: rule fix only — an interactive session continues through phases itself. Rejected as the sole mechanism: one session re-accumulates the very context the token-budget rules warn about; it also dies with the session.
- **Option 4**: adopt an outside open-source harness (OpenHands, LangGraph/CrewAI-class orchestrators, Deep Agents). Rejected: none knows Flow's spec lifecycle, gate stamps, lint invariants, worktree/finish dance or ledger; porting them is a months-scale rewrite of what a manifest field already provides. OpenCode itself (already open source and in use) provides the headless-session primitive the chain builds on.
- **Chosen**: Option 1 plus the rule fix, the agent phase rules and the spec 198 enqueue.

## Problem

Spec 198 Phase A landed and its session ended with "What's next (Phase B, fresh session)" — correct per today's `harness/docs/WORKFLOW.md` wording ("each phase … updates STATE.md as the handoff before the next phase starts", added by spec 199), useless per intent: the owner became the scheduler. The repo already contains the exact mechanism needed — a headless chain (`wave:next` → detached fresh `opencode run` in a per-entry worktree; `wave:finish` → merge, mark done, auto-start next; failure stops and keeps the worktree) — but it is scoped to refactor waves and its queue (`harness/config/waves.json`) is empty. Multi-phase specs have no way to use it, and the docs tell phase-ending agents to stop instead of chaining.

## User scenarios

- As the owner, I approve a phased spec once; each phase then runs to a green stamped gate in its own fresh session and the next phase starts by itself; I only hear about failures.
- As the phase agent, I read my manifest entry, implement exactly my `tasks`, run the mandatory `flow-review` when my change touches a trigger, gate, and call `wave:finish` — the chain starts the next phase.
- As any build agent finishing a phase, I never end my turn with "next phase, fresh session" while unchecked tasks remain: I start the chain entry instead.

## Requirements

- **FR-001**: `harness/lib/waveQueue.js` accepts an optional `tasks` array on a wave entry; when present it must be a non-empty array of unique task ids matching `T\d+`, and validation fails otherwise. A `tasks` entry is a **spec phase**; entries without `tasks` behave exactly as today.
- **FR-002**: `kickoffMessage` for a phase is exactly: `Execute Flow spec phase <id> (<title>) in this worktree: tasks <first>–<last> only. Follow .opencode/agents/flow-wave.md and the attached plan.` — a single-task phase prints just that task id; waves without `tasks` keep the current message byte-for-byte. `buildOpencodeArgs` is otherwise unchanged.
- **FR-003**: `.opencode/agents/flow-wave.md` phase rules: when the manifest entry has `tasks`, the agent implements and checks off **only those task ids** in the spec's `tasks.md`; it **appends** its phase's review as a new `## <phase id>` section of the owning spec's `review.md` (never rewrites or deletes earlier sections); it sets `spec.md` `**Status**: Implemented (YYYY-MM-DD)` only when no unchecked task remains in that spec afterwards (the final phase); and the subagent rule becomes: no subagents except **one bounded `flow-review` reviewer** dispatched when a mandatory trigger applies (`.agents/skills/flow-review/SKILL.md`; read-only brief; no nested fan-out) — a failed dispatch is a blocker to report, never a reason to skip the review.
- **FR-004**: `.opencode/agents/flow-wave.md` final-phase tail: when the remaining tasks require runs on `develop` (matched full runs, spec status advance, `harness/state/STATE.md` handoff), the phase agent completes all worktree-side work first, runs `npm run wave:finish -- <id>`, then `cd`s to the **main checkout** (the removed worktree is no longer a valid cwd) and performs the develop-side steps there; those edits (spec status, task evidence, the `STATE.md` handoff line) land as direct commits on `develop`, like the chain's own manifest commits, and the agent reports their results.
- **FR-005**: `harness/docs/WORKFLOW.md § Branching and worktrees` replaces the "one session per phase" paragraph: a multi-phase spec runs one fresh session per phase **chained without the owner** — each phase is one `tasks` entry in `harness/config/waves.json`, started by `npm run wave:next`, finished by `wave:finish` which starts the next phase; a phase boundary ends the session's context, never the work, and an agent that lands a phase while later-phase tasks remain unchecked starts the next chain entry (or continues itself when no queue exists) instead of ending with "next phase, fresh session"; stop only on a failure, blocker or owner instruction. The rewritten paragraph **retains the phrase "one session per phase"** so `harness/tests/factorySkills.test.ts`'s existing assertion stays green, and that test gains an assertion for the never-"fresh session" clause. `§ Refactor wave chain` gains the same phase wording, and `AGENTS.md` (Refactor waves paragraph), `harness/HARNESS.md` (Refactor waves section, Commands and agent rows) and `harness/README.md` (chain row) name spec phases.
- **FR-006**: `.agents/skills/flow-build/SKILL.md` (§ 6 Build, the finish/report bullets) gains one sentence: a phased spec with unchecked later-phase tasks is enqueued in `harness/config/waves.json` and started with `npm run wave:next` (or continued in-session); never end with "next phase, fresh session" while unchecked work remains and nothing is blocked.
- **FR-007**: `harness/config/waves.json` gains three `pending` phase entries for spec 198: `spec-198-b` (title `Spec 198 Phase B — DMN`, `tasks` `T002`–`T007`, name/branch `spec-198-b-dmn`), `spec-198-c` (title `Spec 198 Phase C — Forms`, `T008`–`T011`, name/branch `spec-198-c-forms`), `spec-198-d` (title `Spec 198 Phase D — Closeout`, `T012`–`T013`, name/branch `spec-198-d-closeout`), each with `spec: specs/198-dmn-form-modelers/spec.md` and `plan: specs/198-dmn-form-modelers/plan.md`; the manifest must validate through `queue.parseManifest`.
- **FR-008**: after the gate and `feature:finish`, the build session runs `npm run wave:next -- --dry-run` (expect the `spec-198-b` command line) and then `npm run wave:next` from the main checkout on `develop`, starting the Phase B session detached and leaving the chain to run B→C→D; the report names the per-entry log paths `wave:next` prints and the failure recovery command (`npm run wave:finish -- <id>` after fixing its worktree).

## Clarifications

- The chain commands keep their `wave:*` names; `tasks` is what marks an entry as a phase. No `phase:*` aliases ship in this spec.
- Phase agents do not edit `harness/config/waves.json` (already denied in `flow-wave.md`); the wrapper owns statuses.
- `feature:finish`'s cost-row association already works for phases: `start-feature --spec` records the spec folder from the entry's `spec` path (`harness/lib/waveRunner.js` `defaultStartFeature`).

## Acceptance criteria

- **AC-001** (FR-001, FR-002): `harness/tests/waveQueue.test.ts` proves: a valid `tasks` entry passes validation; empty, non-`T…`, duplicate and non-array `tasks` fail; the phase kickoff names the task range; the wave kickoff is unchanged.
- **AC-002** (FR-001, FR-002): `harness/tests/waveRunner.test.ts` proves `runNext` on a phase entry marks it running, records the log path and launches with the phase kickoff (task ids visible in the spawned args) exactly as it does for waves.
- **AC-003** (FR-003, FR-004, FR-005, FR-006): `harness/tests/factorySkills.test.ts` asserts the `flow-wave.md` phase rules (only-listed tasks, append-only review sections, last-phase status rule, the one-reviewer exception, the develop-side tail), the rewritten WORKFLOW/AGENTS/flow-build sentences (the WORKFLOW paragraph retains "one session per phase", and the test gains the never-"fresh session" clause), and keeps every existing assertion green; `lint:docs` keeps every path and script reference resolving.
- **AC-004** (FR-007): a harness test reads the repo's `harness/config/waves.json` through `queue.parseManifest` and asserts the three spec-198 entries with their exact `tasks`, `title`, `spec`, `plan`, `branch` and `name` values — and that each `status` is one of `pending`, `running`, `done`, **never a fixed `pending`**: `wave:next` commits `running` for the current phase before its worktree exists, so a phase session's own gate (which runs the full Jest suite) must not fail on its own chain state; later phases legitimately see earlier entries as `done`.
- **AC-005** (FR-008): the build session's report records the dry-run output and the started Phase B (pid/log), and `npm run gate` is green on the exact committed HEAD before the chain starts.

## Out of scope

- `phase:next`/`phase:finish` npm aliases and a separate `flow-phase` agent (the queue's `agent` field already allows one if ever needed).
- Any change to the wave runner's state machine, lock, statuses or failure handling.
- Editing spec 198's tasks/plan content; Phase A is already merged and checked.
- Adopting an outside orchestration framework or changing the OpenCode runtime.
- Any new ADR: ADR 0019's wave chain is extended with a manifest field, not replaced.
- Fixing the 7 pre-existing full-Playwright failures or the ledger's shared-append mechanics (separate graduation items in `harness/state/STATE.md` Next).

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?` — harness checks and pure helpers, Jest under `harness/tests/`.
- Proof: `npx jest harness/tests/waveQueue.test.ts harness/tests/waveRunner.test.ts harness/tests/waveCli.test.ts harness/tests/factorySkills.test.ts`; `npm run lint:docs`; `npm run lint:specs`; live `npm run wave:next -- --dry-run`.
- `npm run gate`.

## Files

| File                                   | Role                                                                                    |
| -------------------------------------- | --------------------------------------------------------------------------------------- |
| `harness/lib/waveQueue.js`             | `tasks` validation and phase kickoff message                                            |
| `.opencode/agents/flow-wave.md`        | Phase rules, one-reviewer exception, develop-side tail                                  |
| `harness/docs/WORKFLOW.md`             | Chained-phase rule replaces "one session per phase"; phase wording in the chain section |
| `AGENTS.md`                            | Refactor waves paragraph names spec phases and the no-pause rule                        |
| `harness/HARNESS.md`                   | Refactor waves section, Commands and agent rows                                         |
| `harness/README.md`                    | Chain row                                                                               |
| `.agents/skills/flow-build/SKILL.md` | Finish-step no-pause sentence                                                           |
| `harness/config/waves.json`            | Three pending spec-198 phase entries                                                    |
| `harness/tests/waveQueue.test.ts`      | AC-001 schema and kickoff tests; AC-004 repo-manifest contract test                     |
| `harness/tests/waveRunner.test.ts`     | AC-002 phase-launch test                                                                |
| `harness/tests/factorySkills.test.ts`  | AC-003 doc and agent contract assertions                                                |
| `specs/200-phase-chain/plan.md`        | Build route and risks                                                                   |
| `specs/200-phase-chain/tasks.md`       | Task list for the build session                                                         |
