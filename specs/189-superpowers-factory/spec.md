# Feature Specification: Superpowers discipline on the Flow software factory

**Spec**: `189-superpowers-factory`
**Mockup**: `(manual)`
**Created**: 2026-12-21
**Status**: Implemented (2026-12-21)
**Workflow**: spec-kit

## Sections

- Understanding
- Problem
- User scenarios
- Factory design
- Document and file ownership
- Target lifecycle
- Requirements
- Clarifications
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

The owner wants Flow to operate as a software factory: an idea is clarified when necessary, paraphrased back for approval, prototyped when UI is involved, implemented with tests, and retained as durable documentation so later agents can safely change it.

The decision is to **fix and extend the existing harness**, not replace it with the upstream Superpowers framework. Superpowers contributes interaction discipline: paraphrase before planning, systematic debugging, test-first implementation, focused fresh-agent review, and verification before completion. Flow's harness remains the authority for enforcement and records: guardrail lints, spec and acceptance evidence, gate stamps, worktrees, ADRs, state, cost and evals.

The implementation must be self-contained in this repository. It must not install the upstream Superpowers plugin, introduce subagent-per-task execution, or create a second competing lifecycle. New skills extend `flow-build` and use existing harness commands as their exit criteria.

## Problem

The harness is mechanically strong but cognitively expensive and incomplete in three behaviours:

1. The same lifecycle is described in several places, and `harness/state/STATE.md` has become a narrative changelog rather than a short handoff.
2. `flow-build` asks questions and presents a plan, but does not require an explicit paraphrase of the owner's request or record that understanding in the spec.
3. There is no dedicated systematic-debugging skill and no mandatory fresh-agent review for changes to shared contracts, security boundaries or the harness itself.

The current spec scaffold has no Understanding or Approaches considered sections, and `lint:specs` cannot reject an empty paraphrase. Existing agent evals grade produced artifacts; they do not prove conversational behaviour from transcripts. These gaps should be corrected without weakening any existing gate, acceptance, worktree, cost or ADR mechanism.

## User scenarios

- As the owner, I give an idea and receive only questions whose answers change the result, followed by a concise paraphrase and an approval-worthy plan before implementation.
- As the owner requesting UI, I receive a tracked mockup and itemised acceptance requirements before production UI work, with verified screenshots and surface hashes before completion.
- As a later agent, I can read the spec, ADR, review note and focused checks to understand what was built, why, and how to change it safely.
- As an agent fixing a defect, I am routed to reproduce and isolate the root cause before editing shared code, rather than patching symptoms.
- As an agent changing a shared contract or the harness, I receive an independent review of the connected code and must resolve critical findings before finishing.
- As the owner of unattended refactor waves, I retain the existing approved-plan workflow and mechanical gate authority without adding interactive questions to unattended runs.

## Factory design

### Two layers, one lifecycle

| Layer | Responsibility | Authority |
| --- | --- | --- |
| Interaction discipline | Clarify, paraphrase, compare approaches, plan, debug systematically, review, and refuse unsupported completion claims | `flow-build`, the new `flow-debug` and `flow-review` skills, and `flow-wave` for unattended work |
| Proof and durable record | Enforce contracts, test the product and harness, preserve decisions and evidence, stamp the exact gated HEAD, merge safely, and record cost/state | `harness/`, `AGENTS.md`, `specs/`, app and harness ADRs, and tracked git hooks |

Superpowers is a source of adapted practices, not an installed runtime or a replacement framework. Each adapted practice exits through an existing Flow artifact or command rather than a parallel Superpowers artifact.

### Practice mapping

| Adapted practice | Flow home | Required exit artifact or check |
| --- | --- | --- |
| Brainstorming / clarifying | `flow-build` and spec `## Understanding` | Questions resolved, paraphrase and assumptions recorded, plan approved |
| Writing plans | Existing spec-kit `plan.md` and `tasks.md` | FR/AC/task traceability accepted by `lint:specs` |
| Test-driven development | `flow-build`, guided by `harness/docs/TESTING.md` | Focused failing check before implementation where the testing contract requires it, then the same check passing |
| Systematic debugging | New `flow-debug` | Reproduction, root-cause note, focused regression test, passing verification |
| Fresh-agent code review | New `flow-review` | `review.md` in the owning spec, findings resolved or explicitly answered |
| Verification before completion | `flow-build` and `flow-wave` | Gate result stamped on the exact HEAD; acceptance verification for covered UI |
| Finishing a branch | Existing feature lifecycle | `feature:finish` merge, cost row, tests on `develop`, worktree cleanup |
| Subagent-driven development | Rejected for routine implementation | Existing token-budget rules remain; only bounded fresh-agent review is added |

### Mechanical versus instructional enforcement

| Promise | Mechanical enforcement | Instructional enforcement |
| --- | --- | --- |
| Understanding is retained | Spec scaffold plus `lint:specs`, with a shrink-only baseline for existing non-compliant specs | `flow-build` asks and paraphrases before planning |
| Debugging starts with evidence | New artifact-based eval task | `flow-debug` requires reproduction and root-cause isolation |
| Risky work receives review | New artifact-based eval task; review artifact required by the skill | `flow-review` trigger rules and blocking findings |
| Completion is proved | Existing gate HEAD stamp and acceptance hashes | `flow-build` and `flow-wave` prohibit unsupported done claims |
| Decisions and artifacts remain discoverable | Existing `lint:docs`, ADR catalog, spec and acceptance lints | Ownership table below and ADR 0027 |

A skill cannot prove that a fresh agent actually reviewed a diff, and artifact-based evals cannot prove the quality of a conversation. These limits must be documented rather than hidden behind a new lint claiming more than it checks.

## Document and file ownership

### Entry points and behaviour

| Path | Place in the factory | Canonical content | This change |
| --- | --- | --- | --- |
| `AGENTS.md` | Root router and standing orders | Scope, stop conditions, invariants, skill routing, gate and non-negotiable lifecycle rules | Add debug/review routing and remove duplicated explanatory detail only where a canonical target remains |
| `.agents/skills/flow-build/SKILL.md` | Default interactive build workflow | Questions, paraphrase, architecture checks, approval, spec/mockup flow, implementation, verification and reporting | Add paraphrase and precedence rules; strengthen completion evidence |
| `.agents/skills/flow-debug/SKILL.md` | New defect workflow | Reproduce, isolate, test the root cause, fix once, verify | Create <!-- lint-docs-ignore --> |
| `.agents/skills/flow-review/SKILL.md` | New bounded independent review | Mandatory path triggers, fresh-agent brief, review artifact, finding resolution | Create <!-- lint-docs-ignore --> |
| `.opencode/agents/flow-wave.md` | Unattended wave executor | Approved spec/plan execution, commit, gate and wave finish | Mirror the HEAD-stamped completion rule without adding interactive steps |
| `skills-lock.json` | Third-party skill inventory | Lets `lint:docs` skip vendored third-party skills | Do not add Flow-owned skills to it |
| `skills/` and bundled product skills | Skills shipped by the extension to users | Product behaviour, not the repo's development workflow | No change |

### Agent guide documents

| Path | Place in the factory | Canonical content |
| --- | --- | --- |
| `harness/README.md` | Harness map | Lifecycle command summary and directory ownership; update if the layout or skill routing changes |
| `harness/docs/ARCHITECTURE.md` | Product architecture | Runtime topology, activation, document/graph/export/AI pipelines, build, module maps and security boundaries |
| `harness/docs/ABSTRACTIONS.md` | Reuse index | Existing abstractions and the “Before you build X, use Y” decision table |
| `harness/docs/RECIPES.md` | Task implementation index | Focused recipes for host, webview, editor, graph, AI and UI changes |
| `harness/docs/TESTING.md` | Verification authority | Test layers, layer selection, testing contract, quality rules and permitted proof |
| `harness/docs/WORKFLOW.md` | Mechanics authority | Commands, hooks, code standards, token budget, branching/worktrees, spec lifecycle, ADRs, packaging and release |
| `harness/docs/DESIGN.md` | Product design authority | Flow visual language, components, interaction, feedback and enforced design rules |
| `harness/docs/DESIGN-TOKENS.md` | Generated token reference | Token tables produced only by the design-token generator |
| `harness/docs/ACCEPTANCE.md` | UI evidence authority | Frame/menu checklist format, required items, screenshot capture and acceptance verification |
| `docs/adr/` | Decisions | App, shared and harness ADRs in one number sequence plus the generated ADR index |
| `docs/adr/adr-catalog.tsv` | Generated decision catalog | Produced and checked by the ADR catalog generator |

### Lifecycle commands and logic

| Path | Place in the factory |
| --- | --- |
| `harness/bin/session-start.js` and `harness/lib/sessionState.js` | Print state/branch notes and clean eligible old worktrees at session start |
| `harness/bin/start-feature.js` | Create an isolated worktree from `develop` and reuse or install dependencies |
| `harness/bin/spec-new.js` and `harness/lib/specs.js` | Scaffold tracked spec, plan, tasks and checklist artifacts |
| `harness/bin/acceptance.js` and `harness/lib/acceptance.js` | Scaffold mockup frames and verify acceptance evidence |
| `harness/bin/gate.js`, `harness/lib/gate.js` and `harness/lib/validation.js` | Select and run required validation levels and stamp the gated HEAD |
| `harness/bin/finish-feature.js` and `harness/lib/finishFeature.js` | Check the gate, record cost, merge, test on `develop` and clean up |
| `harness/bin/chain-next.js`, `harness/bin/wave-finish.js`, `harness/lib/waveQueue.js` and `harness/lib/waveRunner.js` | Own ordered unattended refactor waves and their status transitions |
| `harness/bin/clean-worktrees.js` and `harness/lib/worktreeCleanup.js` | Remove only eligible finished worktrees without unsafe forced deletion |
| `harness/bin/agent-cost.js` and `harness/lib/agentCost.js` | Read local OpenCode session cost/token records |
| `harness/bin/agent-eval.js` and `harness/lib/agentEval.js` | Validate, run and grade tracked agent eval tasks |
| `harness/bin/docs-delta.js` and `harness/lib/docsDelta.js` | Report changes relevant to a docs refresh |
| `harness/bin/install-git-hooks.js` | Point git at the tracked hooks |

### Guardrails, generators and hooks

| Path | Place in the factory |
| --- | --- |
| `harness/checks/lint-architecture.js` | Architecture rules and shrink-only architecture debt |
| `harness/checks/lint-docs.js` | Resolves guidance/ADR/spec/acceptance paths, links, section pointers and inline commands; scans Flow-owned skills |
| `harness/checks/lint-specs.js` | Spec workflow, artifact presence, mockup paths and FR/AC/task traceability; gains Understanding enforcement |
| `harness/checks/lint-acceptance.js` | Frame/menu manifests, required items, runnable checks, screenshot and production-surface evidence |
| `harness/checks/lint-message-contracts.js` | Typed webview/host message contract coverage |
| `harness/checks/lint-command-registration.js` | Declared commands are registered |
| `harness/checks/lint-design-tokens.js` | Design-token documentation remains generated and current |
| `harness/checks/check-untracked-imports.js` | Tracked files do not import untracked files |
| `harness/checks/lint-ratchet-increase.js` and `harness/lib/ratchetIncrease.js` | Prevent ratchet counts from increasing |
| `harness/checks/baselines/` | Shrink-only existing debt; add the Understanding baseline here |
| `harness/gen/generate-adr-catalog.js` | Generate the ADR index/catalog |
| `harness/gen/generate-design-tokens-doc.js` | Generate token documentation |
| `harness/gen/generate-skills.js` | Refresh generated blocks in bundled product skills; not a generator for the new repo-only skills |
| `harness/githooks/pre-commit` | Fast staged/local checks; never a substitute for the gate |
| `harness/githooks/pre-push` | Tracked push-time checks; no push is part of the normal feature finish |
| `harness/tests/` | Jest proof of harness behaviour, including every new rule and fixture |

### Records, configuration and evaluation

| Path | Place in the factory | Target rule |
| --- | --- | --- |
| `specs/<NNN>-<name>/` | Durable feature memory | Spec, approved plan, tasks, checklist, mockups, research, eval reports and review notes live together |
| Each spec's acceptance folder | Durable UI proof | Manifests, itemised checklists, evidence JSON and rendered screenshots |
| `harness/state/STATE.md` | Rolling session handoff | Short current pointers, next work, blockers, open questions and only decision context not already recorded elsewhere |
| `harness/state/branches/` | Parallel branch handoffs | Branch-local notes without shared-state merge conflicts |
| `COSTS.md` | Finished-feature cost ledger | One row per finished feature |
| `harness/config/validation.json` | Gate level selection | Required validation levels by changed paths |
| `harness/config/waves.json` | Ordered wave manifest | Wrapper-owned pending/running/done/failed wave states |
| `harness/evals/tasks/` | Agent promise regression bank | Artifact-based capability/regression tasks, including the three new promises |
| `harness/evals/rubrics/` | Optional judged quality dimensions | Rubrics remain distinct from code-based outcome checks |
| `specs/187-agent-evals/` | Eval run evidence | Transcripts, produced-file packets and reports when trials are explicitly run |

Gitignored scratch remains limited to logs, caches and temporary work. `scripts/` remains app build/package/release tooling. Neither becomes a second home for durable specs or agent workflow rules.

## Target lifecycle

1. `session:start` restores state and branch context.
2. `flow-build` reads the relevant code/docs, asks only decision-changing questions, and paraphrases the goal, scope, assumptions and exclusions.
3. For a feature, `spec:new` creates durable artifacts. Understanding and approaches are filled before implementation; for UI, `mockup:new` creates the frame contract before production work.
4. Architecture reuse and invariants are settled, then a short plan is shown and approved. Unattended waves instead start from their already approved spec/plan.
5. `feature:start` isolates the work. The testing contract selects and writes the focused check first.
6. Implementation follows the approved plan. Defects route through `flow-debug`; plan-changing discoveries stop and are reported.
7. Changes touching mandatory review triggers route through `flow-review`; critical findings block completion and the review is retained in the spec.
8. Focused checks and the gate prove the exact HEAD. UI acceptance rows are verified when applicable. No unsupported done claim is allowed.
9. `feature:finish` records cost, merges into `develop`, tests there and removes finished worktrees. State is a short handoff, not a second changelog.

## Requirements

- **FR-001**: The repository shall retain its self-contained harness as the enforcement and record authority while adapting selected Superpowers practices into Flow-owned skills.
- **FR-002**: The factory documentation shall have one canonical owner for each guide, lifecycle mechanism, hook, guardrail, record and eval surface, with routers linking rather than retelling detail.
- **FR-003**: Interactive feature work shall paraphrase the owner's goal, scope, assumptions and exclusions before implementation and retain that understanding in the spec.
- **FR-004**: The spec scaffold shall include Understanding and Approaches considered sections, and `lint:specs` shall reject missing or placeholder-only Understanding content for every spec-kit spec except entries in a shrink-only legacy baseline.
- **FR-005**: A `flow-debug` skill shall require a reproduction, root-cause isolation, a focused regression check and verification before a defect fix is considered complete.
- **FR-006**: A `flow-review` skill shall require bounded fresh-agent review for changes to shared contracts, security/trust boundaries or the harness, retain a review artifact, and block completion on unresolved critical findings.
- **FR-007**: `flow-build` shall define precedence among build, debug and review skills, and both interactive and wave completion instructions shall require proof on the exact HEAD without adding interaction to waves.
- **FR-008**: `STATE.md` shall be compressed to a short handoff of one-line current pointers and essential non-ADR decision context, while `AGENTS.md` and `WORKFLOW.md` shall be de-duplicated without losing an enforced rule or resolvable reference.
- **FR-009**: ADR 0027 shall record the adopted practices, rejected upstream plugin/migration/subagent-per-task alternatives, enforcement limits and consequences, and the generated ADR catalog shall be refreshed.
- **FR-010**: Artifact-based eval tasks shall cover retained Understanding, reproduction-first debugging and review artifacts for mandatory-review changes, without claiming transcript-level behavioural proof.
- **FR-011**: Harness Jest tests shall cover the new scaffold/lint/ratchet and eval validation behaviour, and all existing harness tests and documentation/spec/eval lints shall remain green.
- **FR-012**: The feature shall finish through the existing gate and feature lifecycle, leaving no unrecorded implementation branch or unsupported completion claim.

## Clarifications

- **Enforcement**: Understanding is a hard error for all spec-kit specs, with current non-compliant specs placed in a shrink-only baseline until backfilled. Removing a baseline entry is required when that spec gains a real Understanding section; stale entries fail.
- **Skill pruning**: deleting generic vendored skills is a separate follow-up feature and is not hidden in this diff.
- **Review trigger**: mandatory for `src/shared/`, security/trust-boundary code (including webview shell/CSP, subprocess/diagram CLI seams and credential/secret handling), `harness/`, and `.opencode/agents/`; optional elsewhere at the owner's or implementing agent's request. The implementing agent must inventory actual matched files rather than treating this list as exhaustive for new security boundaries.
- **Review artifact**: `review.md` in the owning spec records the changed-files scope, reviewer context, findings by severity, resolution and remaining risk. No artifact is required for a docs-only change outside the mandatory paths.
- **Understanding baseline**: it grandfatheres missing/placeholder content only; it does not waive FR/AC/task traceability or any other spec rule.
- **Evals**: new tasks use code-based produced-artifact checks consistent with the current suite. Transcript-based grading of question quality and actual reviewer independence is deferred.

## Acceptance criteria

- **AC-001** (FR-001, FR-009): ADR 0027 and ADR 0019's amendment metadata describe a self-contained integration with no upstream plugin, wholesale migration or routine subagent-per-task execution; the generated ADR catalog check passes.
- **AC-002** (FR-002, FR-008): the ownership map remains accurate, `AGENTS.md`/`WORKFLOW.md` no longer duplicate their selected lifecycle passages, `STATE.md` is at most 40 physical lines, and `lint:docs` passes.
- **AC-003** (FR-003, FR-007): `flow-build` contains an explicit paraphrase-before-plan step, records it in Understanding, and defines bug/debug and mandatory-review precedence.
- **AC-004** (FR-004): a newly scaffolded spec contains both new sections; focused tests prove that missing, empty and placeholder-only Understanding fail, baseline entries alone are exempt, and stale baseline entries fail.
- **AC-005** (FR-005): `flow-debug` routes defect work through reproduction, root cause, regression check and verification, and its paths resolve under `lint:docs`.
- **AC-006** (FR-006): `flow-review` names the mandatory path categories, requires a bounded fresh reviewer and `review.md`, and defines critical findings as blocking.
- **AC-007** (FR-007): `flow-build` and `flow-wave` both prohibit done claims without the gate result stamped on the exact committed HEAD, while wave instructions remain non-interactive.
- **AC-008** (FR-010): the three new eval task definitions validate through the eval suite and use artifact checks for the promised outputs; documentation explicitly states their non-transcript limitation.
- **AC-009** (FR-011): focused harness tests pass, followed by the full harness Jest suite, `lint:docs`, `lint:specs` and eval task validation with no new baseline debt.
- **AC-010** (FR-012): `npm run gate` is green and stamped on HEAD, all tasks are checked, and `feature:finish` merges and records the feature through the normal lifecycle.

## Out of scope

- Installing or tracking the upstream Superpowers plugin as a dependency.
- Replacing the harness, gate, spec-kit, acceptance evidence, worktree lifecycle or ADR process with Superpowers files.
- Routine subagent-per-task implementation or parallel-agent fan-outs.
- Deleting generic vendored skills; that requires a separately reviewable follow-up spec.
- Transcript-based eval judging, automatic proof of reviewer independence, or a new review gate that infers intent from file paths alone.
- Changes to application code under `src/`, bundled product skills under `skills/`, product UI, design tokens or visual acceptance screenshots.
- Rewriting all historic spec prose merely to remove legitimate baseline entries.

## Testing

- Layer: harness Jest unit/fixture tests under `harness/tests/`; no product UI or runtime layer is involved.
- AC-001/AC-002: `npm run generate:adr-catalog -- --check`, `npm run lint:docs`, `npm run lint:specs` and a focused state/docs assertion where appropriate.
- AC-003/AC-005/AC-006/AC-007: static skill-routing assertions in a focused harness test plus `lint:docs`; do not claim these tests prove agent behaviour.
- AC-004: extend `harness/tests/specNew.test.ts` and `harness/tests/lintSpecs.test.ts` with valid, missing, empty, placeholder, exempt and stale-baseline fixtures.
- AC-008: extend `harness/tests/agentEval.test.ts` only if validation logic changes; otherwise run the existing eval validation command and test the new tasks with their fixtures.
- AC-009: `npm test -- harness/tests`, `npm run lint:docs`, `npm run lint:specs`, `npm run lint:evals`.
- AC-010: `npm run gate` followed by `npm run feature:finish` from the feature worktree.

## Files

| File | Role |
| --- | --- |
| `specs/189-superpowers-factory/spec.md` | Factory requirements, design and ownership map |
| `specs/189-superpowers-factory/plan.md` | Implementation sequence and verification commands |
| `specs/189-superpowers-factory/tasks.md` | Traceable implementation checklist |
| `specs/189-superpowers-factory/checklist.md` | Requirements quality checklist |
| `specs/189-superpowers-factory/review.md` | Bounded fresh-review artifact and dispositions |
| `docs/adr/0027-superpowers-skills-on-harness.md` | New cross-cutting decision <!-- lint-docs-ignore --> |
| `docs/adr/0019-harness-lifecycle-and-acceptance.md` | Amendment metadata and any necessary lifecycle clarification |
| `harness/lib/specs.js` | New spec scaffold sections |
| `harness/checks/lint-specs.js` | Understanding validation and legacy baseline handling |
| `harness/checks/baselines/spec-understanding-baseline.json` | Shrink-only existing-spec exemptions <!-- lint-docs-ignore --> |
| `.agents/skills/flow-build/SKILL.md` | Paraphrase, precedence and completion discipline |
| `.agents/skills/flow-debug/SKILL.md` | Systematic defect workflow <!-- lint-docs-ignore --> |
| `.agents/skills/flow-review/SKILL.md` | Mandatory bounded independent review <!-- lint-docs-ignore --> |
| `.opencode/agents/flow-wave.md` | Non-interactive completion proof parity |
| `AGENTS.md` | Skill routing and deduplicated standing orders |
| `harness/docs/WORKFLOW.md` | Canonical mechanics and deduplicated lifecycle text |
| `harness/README.md` | Updated harness/skill map if required |
| `harness/state/STATE.md` | Short rolling handoff |
| `harness/evals/tasks/` | Three artifact-based regression tasks |
| `harness/evals/README.md` | Eval capability and limitation documentation |
| `harness/tests/specNew.test.ts` | Scaffold proof |
| `harness/tests/lintSpecs.test.ts` | Understanding/ratchet proof |
| `harness/tests/agentEval.test.ts` | Eval fixture/validation proof if needed |
| `docs/adr/README.md` and `docs/adr/adr-catalog.tsv` | Generated ADR outputs |
