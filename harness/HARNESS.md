# How the Flow agent harness works

This is the owner's guide to the harness (ADR 0019, amended by ADR 0027).
`harness/README.md` is the quick directory map; this file explains the system,
what is actually enforced, and how to check its health.

**Sections:**
[The software factory](#the-software-factory) ·
[The two layers](#the-two-layers) ·
[The lifecycle](#the-lifecycle) ·
[Skills and routing](#skills-and-routing) ·
[Mechanically enforced vs instructional](#mechanically-enforced-vs-instructional) ·
[Commands](#commands) ·
[Records and where they live](#records-and-where-they-live) ·
[Refactor waves](#refactor-waves) ·
[Checking harness health](#checking-harness-health) ·
[Known limits and gotchas](#known-limits-and-gotchas)

## The software factory

Flow develops itself as a software factory: local agent runners do the work,
the owner decides what to build, and the repository holds the proof and the
durable record. No CI runs. Every gate runs on the machine and stamps the
exact clean HEAD with the levels its changed paths require. The factory stays
lean through one home per record, one lifecycle, bounded subagents and a
documentation tier for docs-only changes.

| Part | What it does | Home |
| --- | --- | --- |
| Owner brief and routing | States the work and picks the discipline; no duplicated detail | `AGENTS.md` |
| Interaction discipline | Questions, paraphrase, options, plan, systematic debugging and focused review | `.agents/skills/` and `.opencode/agents/flow-wave.md` |
| Feature memory | Spec, plan, tasks, checklist, mockups, review and debug notes, acceptance evidence and cost | `specs/<NNN>-<name>/` |
| Decisions | One numbered ADR sequence for product and process, with generated index and catalog | `docs/adr/` |
| Harness | Lifecycle scripts, guardrail lints, generators, hooks, evals and tests | `harness/` |
| Live state | Rolling handoff, session handoffs, branch notes, per-run feedback and escaped defects | `harness/state/` |
| User and agent docs | Public docs, readme, changelog and bundled product skills | `docs/site/`, `README.md`, `CHANGELOG.md`, `skills/` |

The loop:

1. `npm run session:start` prints state, recent handoffs and feedback, cleans
   finished worktrees and warns when the clone is stale or dirty.
2. `flow-build` fact-checks the request, asks only decision-changing questions,
   paraphrases the understanding and plans. A non-trivial or ambiguous idea
   starts in `flow-assess`.
3. `npm run spec:new -- <name>` records the contract, or `npm run mockup:new`
   first for UI. `npm run feature:start -- <name>` creates a worktree from
   fresh `origin/develop`.
4. Implementation is test-first at the layer `harness/docs/TESTING.md` names.
   Defects route through `flow-debug`; changes under `src/shared/`, `harness/`,
   `.opencode/agents/` or security boundaries get one bounded `flow-review`.
5. `npm run gate` runs the required levels from
   `harness/config/validation.json` and stamps the clean HEAD. A commit after
   the gate invalidates the stamp.
6. `npm run feature:finish` merges into `develop`, appends the cost row to the
   owning spec, tests `develop`, removes the worktree and pushes. Before the
   final commit, write one feedback fragment under `harness/state/feedback/`
   and one handoff fragment under `harness/state/handoffs/`.
7. Docs refresh through `flow-docs`; decisions get an ADR with
   `npm run adr:new -- <name>`; unmerged lanes push their branch and report
   residuals without merging or publishing.

Parallel lanes code in separate worktrees; finishing is serial through the
repo-wide lifecycle queue (ADR 0038); each canonical clone syncs from
`origin/develop` (protocol: `AGENTS.md § Three-machine sync`). Mechanics live
in `harness/docs/WORKFLOW.md`; enforcement is the next section. Known limits
stay explicit: local runners depend on the machine's tools and environment,
artifact evals prove artifacts rather than behaviour, and a green pre-commit
hook is not a gate.

## The two layers

Flow keeps its existing proof-and-record machinery and adds interaction
discipline on top. Neither replaces the other.

| Layer                    | Responsibility                                                                                                                                    | Lives in                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Interaction discipline   | Clarify, paraphrase the request, compare approaches, plan, debug systematically, review risky changes, refuse unsupported completion claims       | `flow-build`, `flow-debug`, `flow-review`, and `.opencode/agents/flow-wave.md` for unattended work |
| Proof and durable record | Enforce contracts, test the product and harness, preserve decisions and evidence, stamp the exact gated HEAD, merge safely, record cost and state | `harness/`, `AGENTS.md`, `specs/`, ADRs, gate stamps, acceptance evidence and evals                |

The practical rule: a skill cannot prove that a review happened or that
debugging came before a fix. The harness records what can be checked, and the
skills tell the agent how to behave in between.

## The lifecycle

1. **Start the session.** `npm run session:start` prints
   `harness/state/STATE.md`, the branch notes and the harness-feedback digest
   (recent `harness/state/feedback/` fragments and check-ids repeated
   across rows, flagged as graduation candidates), then removes finished
   worktrees from earlier sessions.
2. **Understand before planning.** `flow-build` reads the relevant code and
   docs, asks only decision-changing questions, and states the goal, scope,
   assumptions, exclusions and paraphrase. For a non-trivial feature or
   ambiguous idea, `flow-assess` first runs GitHub Spec Kit's upstream
   `assess` stages (with bounded DeepSeek prototypes when useful) and stops on
   `kill` or `needs-clarification`; only a `go` proceeds to spec writing.
3. **Create durable artifacts.** For a feature, `npm run spec:new -- <name>`
   creates `specs/<NNN>-<name>/` with `spec.md`, `plan.md`, `tasks.md` and
   `checklist.md`. Fill `## Understanding` and `## Approaches considered`
   before implementation. For UI, `npm run mockup:new -- <name> --html <path>`
   creates the spec, frame manifest and acceptance checklist first.
4. **Plan and approve.** The agent settles architecture reuse, invariants and
   the test layer, then shows a short plan for approval. Unattended waves start
   from their already approved spec and plan.
5. **Isolate the work.** `npm run feature:start -- <name>` creates a worktree
   under `.opencode/worktrees/<name>` from `develop` and links or installs
   `node_modules`. Work in that worktree and make it the agent session Location
   (start the session there or move it; a shell `cd` alone does not move it) so
   reviewer artifact permissions and cost tracking use the worktree.
6. **Implement test-first.** Write the focused check at the layer named in
   `harness/docs/TESTING.md`, make the smallest complete change, and keep
   checkboxes current. Defects go through `flow-debug`.
7. **Review risky changes.** Changes under `src/shared/`, `harness/`,
   `.opencode/agents/` or security/trust boundaries get one bounded fresh
   `flow-reviewer` before the gate, with `review.md` kept in the owning spec
   and its metadata block (`Base`, `Head`, `Reviewer`, `Model`, `Verdict`)
   covering the diff. `npm run check:review-model` checks the pinned reviewer
   model first; a failed dispatch is a blocker. `lint:review` is a gate level
   and fails when the artifact is missing or stale.
8. **Prove the exact HEAD.** Run focused checks, verify acceptance rows with
   `npm run acceptance:verify -- <file>` where applicable, then `npm run gate`.
   The gate stamps the clean HEAD with per-level results and platform.
9. **Finish.** Before the final commit and gate, write and commit one
   feedback fragment `harness/state/feedback/<date>-<slug>.md` holding one
   table row (date, spec, friction or `none`, optional proposed fix); when the
   change kills a friction recorded earlier in that folder, the spec's
   `## Understanding` names that friction text, so search links the fix back
   to the row it closes. A commit after the gate invalidates its stamp. `npm run feature:finish` checks the gate, merges
   into `develop`, appends the run's cost row to the owning spec's `cost.md`
   and deletes the branch notes in one commit on `develop`, runs `npm test`
   there when the base moved, and removes finished worktrees and branches.
   Then leave the worktree.
10. **Leave a handoff.** Write one session fragment under
    `harness/state/handoffs/` on the branch before finishing; curate
    `harness/state/STATE.md` on `develop` only when the live Now/Next view
    changes. Branch notes stay in `harness/state/branches/<branch>.md`.

## Skills and routing

| Skill or agent                          | When it runs                                                                                                                                                                                                                                                           |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.agents/skills/flow-assess/SKILL.md`   | Before a non-trivial spec: run the upstream GitHub Spec Kit `assess` stages (`.agents/skills/speckit-assess-*/SKILL.md`) and use bounded DeepSeek subagents to prototype and score competing concepts; stop on `kill` or `needs-clarification`, hand a `go` to `spec:new` |
| `.agents/skills/flow-build/SKILL.md`    | Default interactive entry: questions, architecture, paraphrase, plan approval, implementation, verification                                                                                                                                                            |
| `.agents/skills/flow-debug/SKILL.md`    | A defect or unexpected behaviour: capture evidence, reproduce, isolate the root cause, record it in the owning spec (`debug.md` or a linked section), fix test-first, verify, return to `flow-build`                                                                   |
| `.agents/skills/flow-review/SKILL.md`   | Mandatory for `src/shared/`, `harness/`, `.opencode/agents/` and security/trust boundaries; optional elsewhere. Dispatch `flow-reviewer`, report-only, findings in `review.md`; require stale-test/spec checks; critical/high correctness, security, data-loss or contract findings block completion |
| `.opencode/agents/flow-reviewer.md`     | Pinned implementation reviewer (`openrouter/~z-ai/glm-flash-latest`); read-only except `review.md`, writes the metadata block, findings and stale-test/spec updates                                                                                                   |
| `.opencode/agents/flow-spec-reviewer.md`| Required advisory spec reviewer (`openrouter/~z-ai/glm-flash-latest`); writes `spec-review.md` before implementation; verdict not gate-blocking, missing artifact shows as a non-failing `lint:specs` advisory notice                                                        |
| `.opencode/agents/flow-wave.md`         | Unattended refactor wave or spec phase started by `wave:next`; implements only its entry (a phase's listed tasks), commits, gates and calls `wave:finish`                                                                                                              |

Development-workflow skills live under `.agents/skills/` so other coding agents
can read them. `.opencode/skills/` holds only the generated dogfood copies of
bundled product skills; upstream Spec Kit skills live under `.agents/skills/`
and are CLI-managed. `.opencode/agents/flow-wave.md` stays OpenCode-only.

`flow-build` is the default. A non-trivial idea starts in `flow-assess`; a
defect starts in `flow-debug`; risky work goes through `flow-review` after
focused checks and before the gate; review never replaces a failing gate.

## Mechanically enforced vs instructional

| Promise                               | Mechanical check                                                                                                                                                                                                                                              | Instructional only                                                     |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Specs record what the owner asked for | `lint:specs` rejects a missing, empty or placeholder `## Understanding` on spec-kit specs outside fenced code; the shrink-only legacy baseline `harness/checks/baselines/spec-understanding-baseline.json` is empty                                           | Paraphrase quality, `## Approaches considered` content                 |
| Specs stay traceable                  | `lint:specs`: unique three-digit spec numbers, workflow marker, `FR-###`/`AC-###` coverage, checked tasks before `Implemented`, no `tmp/` paths, mockups under `specs/`; non-failing advisory notice when a spec-kit spec has no `spec-review.md`            | Whether the plan is genuinely smallest or good                         |
| Docs and pointers resolve             | `lint:docs`: inline paths, section pointers, relative links, inline `npm run`/`node` scripts across guidance (including this file), skills, ADRs, specs and acceptance checklists                                                                             | Whether the prose is true beyond the pointers                          |
| UI matches its mockup                 | `lint:acceptance` + `acceptance:verify`: manifest rows, required items, runnable checks, screenshot and production-surface hashes                                                                                                                             | Visual quality beyond the recorded check                               |
| Code obeys architecture rules         | `lint:arch`, `lint:css`, `lint:message-contracts`, `lint:command-registration`, `lint:ratchet-increase`, `lint:untracked-imports`, `lint:encoding`, `lint:dead-code`, generators                                                                              | Intent when a rule needs a judgement call                              |
| Completion is proved                  | `npm run gate` runs the levels required for the changed paths (documentation tier for docs-only changes, ADR 0030) and stamps the clean HEAD with the tier; `feature:finish` refuses an unstamped/dirty or failed HEAD or a branch without an associated spec | That an agent did not skip a review or rush debugging                  |
| Risky changes have a review artifact  | `lint:review` (gate level) requires a `review.md` metadata block covering the branch diff when mandatory trigger paths change; `check:review-model` checks the pinned reviewer model; `wave:next` fails fast when it is unavailable | Reviewer independence, finding quality, whether the review was thoughtful |
| Debugging and review leave records    | `harness/tests/factorySkills.test.ts` asserts routing instructions; eval tasks check produced artifacts                                                                                                                                                       | Reproduction before a fix, conversation quality                        |
| Core guardrails run every commit      | `harness/githooks/pre-commit` runs ESLint on staged TS, `lint:css`, `lint:arch`, `lint:untracked-imports`, `lint:encoding` (`--staged`)                                                                                                                       | The rest of `lint:all` until the gate                                  |
| Existing debt only shrinks            | Baselines in `harness/checks/baselines/` fail on new violations and on stale entries                                                                                                                                                                          | —                                                                      |

The baseline files are intentional grandfathered debt, never a way to waive a
rule for new work. AI/agent behaviour is documented by artifact evals under
`harness/evals/tasks/` (`harness/evals/README.md`), not proven by those checks.

## Commands

| Command                                                               | Purpose                                                                                                                                                                    |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run session:start`                                               | Print state, branch notes and the harness-feedback digest (recent rows, repeated check-ids as graduation candidates), clean finished worktrees (`--no-clean` reports only) |
| `npm run feature:start -- <name>`                                     | Create a worktree from `develop` for isolated work and record its owning spec (`--spec` or matching spec folder)                                                           |
| `npm run spec:new -- <name>`                                          | Scaffold `spec.md`, `plan.md`, `tasks.md`, `checklist.md`                                                                                                                  |
| `npm run adr:new -- <name>`                                           | Scaffold the next free `docs/adr/` record and refresh the index and catalog                                                                                                |
| `npm run mockup:new -- <name> --html <path>`                          | Create mockup spec, frame manifest, checklist and copy mockup into the spec's `acceptance/` folder                                                                         |
| `npm run gate`                                                        | Stamp fast path without the queue; otherwise queue FIFO, recheck the stamp, run required levels from `harness/config/validation.json` (documentation tier for docs-only changes) and stamp clean HEAD with the tier |
| `npm run feature:finish`                                              | Wait in the lifecycle queue, gate check (internal gate reuses the hold via matching token), merge, cost row in the owning spec's `cost.md` and notes on `develop`, test on `develop`, cleanup |
| `npm run lint:all`                                                    | All guardrail lints and generators' `--check` modes                                                                                                                        |
| `npm run lint:docs` / `lint:specs` / `lint:acceptance` / `lint:evals` | Focused documentation, spec, acceptance and eval validation                                                                                                                |
| `npm run test -- harness/tests` / `test:harness`                      | Harness Jest suite (the `test:harness` level runs in the documentation tier)                                                                                               |
| `npm run acceptance:verify -- <file>`                                 | Record screenshot, required-item and production-surface evidence                                                                                                           |
| `npm run eval:agent -- list\|check\|grade\|run`                       | Agent eval tasks: list, validate, grade a tree, or run isolated trials                                                                                                     |
| `npm run wave:next` / `npm run wave:finish -- <wave-id>`              | Start or finish the next unattended refactor wave or spec phase                                                                                                             |
| `npm run test:playwright:smoke` / `test:e2e:smoke` / `test:visual`    | Browser, VS Code E2E and visual suites used by the gate                                                                                                                    |
| `npm run gate:release`                                                | Full release gate: lint, build, Jest, full Playwright, full E2E                                                                                                            |

More detail: `harness/docs/WORKFLOW.md`, `harness/docs/TESTING.md` and
`harness/docs/ACCEPTANCE.md`.

## Records and where they live

| Record                                                                 | Location                                                                                                  |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Pre-spec assessment artifacts (intake, research, define, shape, decide) | `.specify/assessments/<slug>/` (upstream GitHub Spec Kit `assess`)                                         |
| Feature spec, plan, tasks, checklist, research, review and debug notes | `specs/<NNN>-<name>/`                                                                                     |
| Mockup acceptance manifests, checklists, evidence and screenshots      | the owning spec's `acceptance/` folder                                                                    |
| Project handoff and per-branch notes                                   | `harness/state/STATE.md`, `harness/state/handoffs/`, `harness/state/branches/`                             |
| Harness self-evaluation (one file per finished run)                    | `harness/state/feedback/`                                                                                 |
| Finished-run cost row                                                  | the owning spec's `cost.md`, written by `feature:finish`                                                  |
| Decisions (app and harness share one number sequence)                  | `docs/adr/` with the generated index and `docs/adr/adr-catalog.tsv`; `npm run adr:new` scaffolds the next |
| Agent eval tasks, rubrics and results                                  | `harness/evals/`, `specs/187-agent-evals/`                                                                |
| Gate stamp                                                             | `flow-gate.json` in the worktree's own git directory                                                      |

Spec numbering is three digits and unique across `specs/`; `lint:specs`
rejects duplicate numbers.

## Refactor waves

`harness/config/waves.json` holds the ordered wave manifest. An entry with a
`tasks` list is a spec phase restricted to those task ids; entries without
`tasks` are refactor waves. `npm run wave:next` takes the lock, marks the next
pending entry `running`, creates its worktree and launches a detached fresh
OpenCode session using `.opencode/agents/flow-wave.md` with the plan attached.
`npm run wave:finish -- <wave-id>` delegates to
`harness/bin/finish-feature.js` and advances the chain only on exit 0. Statuses
are `pending`, `running`, `done`, `failed`; the wrapper owns the manifest, the
agent never edits it. A phase boundary ends the session's context, never the
work: with unchecked tasks remaining the chain starts the next phase instead of
pausing. With an empty queue (`waves: []`) `npm run wave:next` reports no
pending waves. Machinery details are in `harness/docs/WORKFLOW.md § Refactor
wave chain`.

## Checking harness health

Run these in the main checkout:

```bash
npm test -- harness/tests
npm run lint:docs
npm run lint:specs
npm run lint:acceptance
npm run lint:evals
npm run generate:adr-catalog -- --check
npm run lint:all
```

`npm run gate` is the full proof for a feature HEAD, but it is much slower and
includes builds, Jest, Playwright and E2E. A green `pre-commit` hook is only
the fast subset.

## Known limits and gotchas

- **Cost rows are recorded after the merge.** `feature:finish` merges the
  branch first and then appends the cost row on `develop`, so parallel
  finished features do not conflict on the append-only ledger. Gate and finish
  share the repo-wide FIFO lifecycle queue (ADR 0038); a stamped clean HEAD's
  gate skips the queue. `npm run gate:release` stays separate (follow-up), and
  old pre-Phase-2 worktrees must update or run gate/finish from the updated
  main checkout.
- **Artifact evals prove artifacts, not behaviour.** They cannot prove a
  review was independent or that a reproduction happened before a fix.
- **The gate stamp is per worktree and per clean HEAD.** Any commit after the
  gate invalidates it; `feature:finish` reruns the gate.
- **`lint:all` and the gate read the working tree.** Do not run them while
  another session is merging or checking out files in the same checkout.
