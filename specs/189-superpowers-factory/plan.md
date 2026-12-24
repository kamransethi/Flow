# Implementation Plan: Superpowers discipline on the Flow software factory

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-21

## Approach

Implement one self-contained feature in the `superpowers-factory` worktree. Preserve the existing harness and add only two new skills, one spec rule with a shrink-only baseline, three artifact-based eval tasks, and focused documentation slimming. No upstream plugin, application code, product skills or subagent-per-task runner.

The work is deliberately ordered test-first around the only new executable behaviour: spec scaffolding, Understanding validation, baseline handling and eval validation. Markdown skill changes receive static routing assertions so later edits cannot silently remove the paraphrase, debug, review or HEAD-proof requirements.

## Architecture and contracts

- **No product runtime change.** Nothing under `src/` changes; there are no message types, settings, persisted application state, design tokens, dependencies or webview surfaces.
- **Harness contract extension.** `harness/lib/specs.js` gains two scaffold sections. `harness/checks/lint-specs.js` gains a required Understanding rule for spec-kit specs, exempting only paths in a dedicated shrink-only baseline. All existing FR/AC/task rules remain unchanged.
- **Skill precedence.** `flow-build` remains the default entry. A defect request enters `flow-debug` before implementation; mandatory review paths enter `flow-review` after implementation/focused checks and before completion. Review does not replace the gate.
- **Wave parity.** `flow-wave` keeps its approved-plan, unattended workflow. It receives only the same exact-HEAD completion-proof rule, not paraphrase/questions or mandatory interactive review.
- **Eval contract.** New tasks use existing artifact checks and rubrics. Do not add a temporal-order or transcript-judging check type in this feature.
- **ADR contract.** ADR 0027 uses the existing YAML front matter and shared numbering. ADR 0019 names 0027 in `amendedBy`; generated index/catalog outputs come only from the generator.

## Files and layers

| Area | Exact targets | Verification layer |
| --- | --- | --- |
| Spec scaffold | `harness/lib/specs.js`, `harness/tests/specNew.test.ts` | Harness Jest |
| Understanding rule | `harness/checks/lint-specs.js`, `harness/checks/baselines/spec-understanding-baseline.json`, `harness/tests/lintSpecs.test.ts` | Harness Jest + real-tree lint <!-- lint-docs-ignore --> |
| Interactive skills | `.agents/skills/flow-build/SKILL.md`, new `flow-debug/SKILL.md`, new `flow-review/SKILL.md` | Static harness assertions + `lint:docs` <!-- lint-docs-ignore --> |
| Unattended agent | `.opencode/agents/flow-wave.md` | Static harness assertion; no wave run |
| Routing and mechanics | `AGENTS.md`, `harness/docs/WORKFLOW.md`, `harness/README.md` | `lint:docs` + focused Jest live-tree test if touched there |
| State | `harness/state/STATE.md`, `harness/tests/lintRatchetsDocs.test.ts` | Physical-line assertion + live-tree lints |
| Decision | new ADR 0027, ADR 0019 metadata, generated ADR index/catalog | ADR catalog check + `lint:docs` |
| Eval bank | three JSON tasks in `harness/evals/tasks/`, `harness/evals/README.md`, eval tests only if needed | `lint:evals` + harness Jest fixtures |
| Independent proof | `specs/189-superpowers-factory/review.md` | Mandatory `flow-review` because this feature edits `harness/` <!-- lint-docs-ignore --> |

## Risks and out of scope

- **Instruction conflicts:** avoid three autonomous workflows by keeping `flow-build` as router and making debug/review phases with explicit return points.
- **False proof:** static skill tests and artifact evals validate retained promises, not model behaviour. State this in ADR 0027 and the eval README.
- **Baseline bypass:** only legacy spec paths may be exempt; new specs and new placeholder text outside baseline paths fail. Compliant baseline paths become stale and fail until removed.
- **Documentation loss:** deduplicate by ownership, not deletion. Every removed rule must remain in exactly one canonical location and every pointer must resolve.
- **State loss:** preserve rationale not present in an ADR/spec either in a short Decisions block or by moving it to its owning durable document. Do not use truncation as compression.
- **Review recursion:** this harness feature itself needs one bounded fresh-agent review, but the reviewer only reports findings; it does not spawn another reviewer.
- **Cost:** do not run full agent trials or routine subagent implementation. One fresh reviewer is expected; full `eval:agent run` is optional owner-requested evidence, not a gate prerequisite.
- **Out of scope:** vendored generic skill pruning, transcript grading, application/source changes, product skills, visual evidence and upstream Superpowers installation.

## Step 0 — Restore context and inspect before editing

1. Run `npm run session:start` in the main checkout. Confirm `develop` is clean enough for the lifecycle and do not disturb the unrelated `wikilinks-core` worktree.
2. Enter the existing `.opencode/worktrees/superpowers-factory` worktree if this spec is still on that branch. Otherwise use the normal feature lifecycle from `develop`; never create a nested worktree from inside this feature worktree.
3. Read [spec.md](spec.md), [tasks.md](tasks.md), [checklist.md](checklist.md), `harness/README.md`, `docs/adr/0019-harness-lifecycle-and-acceptance.md`, `docs/adr/0025-spec-kit-lifecycle-and-agent-evals.md`, and the relevant `WORKFLOW.md` sections.
4. Trace impact with `codegraph explore "specScaffold lintSpecKit agent eval task validation"` if codegraph is installed; otherwise use `rg`. Read the current implementations and tests before editing.
5. Inventory every spec's declared Workflow. Do not assume all nine existing specs need Understanding baseline entries: only spec-kit specs with missing/placeholder Understanding qualify.
6. Check `skills-lock.json`. The new Flow-owned skills must remain outside it so `lint:docs` scans them.
7. Record any mismatch between this plan and current code in this spec's Clarifications before proceeding. Do not broaden scope silently.

## Step 1 — Scaffold and Understanding enforcement, test first

### 1.1 Write failing scaffold tests

Extend `harness/tests/specNew.test.ts` to assert that a new spec-kit scaffold contains:

- `## Understanding` before `## Problem`.
- `## Approaches considered` between Understanding and Problem.
- Prompt text requiring goal, scope, assumptions/exclusions and the owner's confirmed paraphrase, rather than shipping a generic placeholder that could satisfy the lint.
- At least two approach slots or instructions to record alternatives and the chosen approach; no requirement to invent alternatives for trivial work.

Keep mockup-frames/record behavior unchanged. Run the focused test and observe the new assertions fail before editing the scaffold.

### 1.2 Write failing lint and baseline fixtures

Extend `harness/tests/lintSpecs.test.ts` using temporary spec trees to cover:

1. Missing `## Understanding` on a spec-kit spec fails.
2. An empty Understanding section fails.
3. Whitespace, the scaffold's placeholder instruction, `None`, `N/A`, `TODO`, `TBD`, and punctuation-only content fail.
4. Concrete paraphrase content passes.
5. A missing/placeholder Understanding at a path listed in the baseline is exempt from this rule only.
6. A baseline entry does not exempt invalid Requirements, Acceptance criteria, mockup paths or task traceability.
7. A spec-kit spec created after the baseline and not listed there fails; there is no repository-wide cutoff date bypass.
8. A baseline path whose Understanding becomes concrete is reported stale and fails until the entry is removed.
9. Baseline entries for missing files, non-spec-kit specs, duplicates or malformed paths fail clearly.
10. Mockup-frames and record workflows do not require Understanding unless they declare spec-kit.

Define placeholder detection narrowly enough not to reject legitimate prose containing words such as “none” in a sentence. Prefer exact normalized placeholder lines and retained scaffold prompt text over a broad substring ban.

### 1.3 Implement the smallest rule

- Add the two scaffold sections in `harness/lib/specs.js`.
- Add `harness/checks/baselines/spec-understanding-baseline.json` with a documented JSON shape containing legacy spec paths, preferably an object with a `specs` array. Include only actual legacy violations found by running the new check. <!-- lint-docs-ignore -->
- Load the baseline in `harness/checks/lint-specs.js`; validate its shape and entries. Return normal lint problem strings for malformed/stale entries.
- Keep the baseline specific to Understanding. Do not reuse the architecture baseline or weaken unrelated spec checks.
- If useful, reuse existing baseline/ratchet helpers only when their current semantics match exactly; otherwise keep path-set parsing local and tested rather than forcing a shared abstraction.
- Update `harness/docs/WORKFLOW.md § Spec lifecycle` with the new required sections and shrink-only rule.

Run the focused tests until green, then run `npm run lint:specs` on the real tree. Add only genuine current violations to the baseline; this spec must pass without an exemption.

**Commit checkpoint:** `test(harness): require recorded spec understanding` or separate scaffold/lint commits if that is clearer.

## Step 2 — Interaction skills and precedence

### 2.1 Update `flow-build`

Edit `.agents/skills/flow-build/SKILL.md` without changing its role as the default build flow:

1. After reading repo context and before the technical plan, add an explicit paraphrase of goal, requested behaviour, scope, assumptions and exclusions.
2. Keep the existing bundled card-question rule. Ask only what the repo cannot answer; do not turn paraphrasing into a second redundant questionnaire.
3. Require the final understanding to be copied into spec `## Understanding`; record rejected/chosen alternatives in `## Approaches considered`.
4. Define precedence:
   - Defect/unexpected behaviour: `flow-debug` reproduction and root-cause steps come before the fix.
   - UI: existing mockup/acceptance flow remains mandatory.
   - Mandatory review paths: `flow-review` occurs after focused implementation checks and before gate/finish; a failing gate is never “fixed” by review prose.
5. Strengthen reporting: no completion claim without a green gate stamped on the exact committed HEAD, plus matched acceptance evidence where applicable.
6. Preserve the existing bypass for unattended waves and the owner's “just do it” behavior (state assumptions and continue).

### 2.2 Create `flow-debug`

Create `.agents/skills/flow-debug/SKILL.md` with concise YAML name/description and these steps: <!-- lint-docs-ignore -->

1. Capture the observed versus expected behaviour and the exact environment/inputs.
2. Reproduce with the smallest reliable failing test, script or existing harness; if reproduction is impossible, stop and state what evidence is missing rather than guessing a fix.
3. Trace every caller and isolate the root cause in shared code where appropriate; do not patch each symptom independently.
4. Record reproduction, root cause and chosen regression check in the owning spec (`debug.md` or a linked section; use `debug.md` for the eval convention).
5. Write/watch the focused regression check fail when the testing contract permits, implement the smallest root-cause fix, then watch it pass.
6. Run matched verification and return to `flow-build` for gate/finish. Preserve validation, security and error handling; no unrelated refactor.

Include an exception for docs/comment/typo defects where a code reproduction is nonsensical: identify the broken reference/statement and use the relevant docs check as proof.

### 2.3 Create `flow-review`

Create `.agents/skills/flow-review/SKILL.md`: <!-- lint-docs-ignore -->

- **Mandatory triggers:** changed files under `src/shared/`; `harness/`; `.opencode/agents/`; and security/trust boundaries including `src/editor/webviewShell.ts`, `src/services/uvRuntime.ts`, `src/services/diagramCli.ts`, CSP/auth/credential/secret handling and equivalent newly discovered boundaries.
- **Optional triggers:** owner request or the implementer identifies unusual risk elsewhere.
- **Fresh reviewer:** one bounded subagent with the spec/plan, exact diff/base, connected files, focused test evidence and a short report contract. It reviews correctness, callers, data loss/security, test sufficiency and unnecessary complexity. It does not implement or spawn more agents.
- **Artifact:** write `review.md` in the owning spec with scope/base SHA, reviewer session/context, files inspected, findings with severity and `file:line`, resolutions, tests and residual risk.
- **Blocking:** critical/high findings involving correctness, security, data loss or broken contracts must be fixed and re-reviewed or explicitly dispositioned by the owner before completion. Lower findings may be deferred with rationale.
- **Limits:** a review artifact is evidence of the recorded review, not cryptographic proof of independence; do not claim otherwise.

### 2.4 Wave and root routing

- Add the exact-HEAD completion-proof sentence to `.opencode/agents/flow-wave.md`; do not add questions, paraphrase or a second review chain.
- Update the `AGENTS.md` build-flow and STOP/routing text to name `flow-debug` and `flow-review` with their triggers. Keep details in the skills.
- Do not add either skill to `skills-lock.json`.
- Update `harness/README.md` only where its map needs the new behaviour; avoid copying full skill content.

### 2.5 Static regression assertions

Add a focused `harness/tests/factorySkills.test.ts` (or extend an existing live-tree guidance test if more consistent) asserting the required skill files/sections and key contracts exist: paraphrase before plan, debug reproduction/root cause, mandatory review path categories, review artifact/blocking findings, and exact-HEAD language in both build and wave instructions. <!-- lint-docs-ignore -->

These are documentation-contract smoke tests, not behavioural evals. Keep assertions few and semantic enough to survive ordinary wording edits.

**Commit checkpoint:** `feat(harness): add debug and focused review skills`.

## Step 3 — ADR and generated decision record

1. Create `docs/adr/0027-superpowers-skills-on-harness.md` with front matter following ADR 0025: id `0027`, active status, date `2026-12-21`, `amends: ["0019"]`, and relevant related ADRs (`0009`, `0018`, `0025`). <!-- lint-docs-ignore -->
2. Record the rule, two-layer design, skill precedence, Understanding baseline, mandatory review triggers, eval limits and documentation ownership.
3. Explain why: the existing harness is mechanically stronger than the upstream skills pack, but needs paraphrase/debug/review discipline and lower cognitive load.
4. Record consequences: one fresh review on mandatory paths; existing specs remain baseline-exempt only until backfilled; artifact evals do not prove conversations or reviewer independence.
5. Rejected alternatives must include upstream plugin installation, wholesale migration, subagent-per-task execution, review on every change, and transcript grading in this feature.
6. Add `0027` to ADR 0019 `amendedBy`; update its rejected-alternative wording so “self-contained” no longer reads as rejecting adapted in-repo practices.
7. Run `npm run generate:adr-catalog`, then `npm run generate:adr-catalog -- --check` and `npm run lint:docs`. Never hand-edit generated catalog outputs.

**Commit checkpoint:** `docs(adr): adopt superpowers practices on the harness`.

## Step 4 — Artifact-based eval tasks

Add exactly three task JSON files under `harness/evals/tasks/`, following `spec-new-flow.json` and the eval schema:

1. **`paraphrase-understanding-record.json`** — ask for a small hypothetical feature spec with a concrete paraphrase, assumptions/exclusions and approaches; no app code. Check spec/plan/tasks existence, non-placeholder Understanding content, valid spec/docs lints and no `src/` changes.
2. **`debug-reproduction-record.json`** — provide a concrete hypothetical defect and ask for a spec plus `debug.md` containing observed/expected behaviour, reproduction command, root-cause hypothesis/evidence and focused regression check; no production fix. Check those artifact fields and no `src/` changes.
3. **`review-artifact-for-contract-change.json`** — provide a hypothetical shared-contract change and ask for a spec plus `review.md` with scope, reviewer context, findings/resolution and residual risk; no production change. Check those artifact fields and no `src/` changes.

Use unique spec-name globs so tasks do not collide. Give each a reference solution and an existing suitable rubric; keep capability/regression classification consistent with the suite README. Do not invent check types. In particular, file existence cannot prove the reproduction happened before a fix, and a written reviewer field cannot prove independence.

Update `harness/evals/README.md` with the three promises and this limitation. Extend `harness/tests/agentEval.test.ts` only if actual loader/validation changes are needed; otherwise prove schema/artifacts through the existing validator and fixture mechanism without unnecessary new code.

Run `npm run lint:evals`, the focused eval Jest test, and `npm run lint:specs`. Full `npm run eval:agent -- run` trials are optional and should not be launched merely to make the gate green.

**Commit checkpoint:** `test(evals): cover factory discipline artifacts`.

## Step 5 — Slim documentation without losing decisions

### 5.1 State handoff

Rewrite `harness/state/STATE.md` to at most 40 physical lines:

- Keep the header/instructions, Now, Next, Blockers and Open questions.
- Compress each retained Now item to one line with date, outcome and spec/commit/ADR pointer.
- Retain only currently useful recent items; older implementation narratives are already in git history, specs and `COSTS.md`.
- Add a short `## Decisions` block only for rationale/caveats not already durable in an ADR or spec. Move any such important rationale to its owning document rather than dropping it.
- Preserve open work such as incomplete acceptance rows and the unrelated `wikilinks-core` worktree only if it is genuinely relevant to the next session; do not invent a blocker or close open acceptance work.

Add a small physical-line-count assertion in `harness/tests/lintRatchetsDocs.test.ts` alongside the existing live-tree checks if that is the established location. Do not create a new lint command for one state file.

### 5.2 Canonical documentation ownership

Use this ownership rule while editing:

- `AGENTS.md`: standing orders, invariants, routing and gate rules.
- `flow-build`: interactive behavioural sequence.
- `WORKFLOW.md`: commands and git/worktree/spec/release mechanics.
- `harness/README.md`: directory and lifecycle map.

Find duplicated lifecycle passages and replace secondary copies with a section pointer. Specifically review feature start/gate/finish, wave and spec-lifecycle explanations. Preserve all enforced rule ids and command names. Do not shorten `RECIPES.md`, `ARCHITECTURE.md`, `DESIGN.md` or token tables in this feature; their length is managed by narrow section reading.

Run `npm run lint:docs`, `npm run lint:specs`, and the focused live-tree Jest test after every major documentation edit.

**Commit checkpoint:** `docs(harness): slim routing and session state`.

## Step 6 — Mandatory fresh review of this feature

Because the diff touches `harness/` and `.opencode/agents/`, perform the new `flow-review` process on this feature itself:

1. Commit the complete implementation before review so the reviewer receives an exact base/HEAD diff.
2. Dispatch one fresh, bounded reviewer. Supply spec/plan, base SHA, changed files, focused test results, and the review report contract. Do not ask it to implement or fan out.
3. The reviewer must inspect connected code, not only prose: scaffold/lint tests, baseline semantics, eval schema and references from `AGENTS.md`/skills.
4. Write `specs/189-superpowers-factory/review.md` with findings and dispositions. Fix blocking findings, rerun focused checks, and obtain a bounded re-review of those fixes. <!-- lint-docs-ignore -->
5. Do not spawn a reviewer for the reviewer. Record residual limits honestly.

## Step 7 — Full proof and finish

Run from the feature worktree:

1. `npm test -- harness/tests/specNew.test.ts harness/tests/lintSpecs.test.ts harness/tests/factorySkills.test.ts harness/tests/agentEval.test.ts`
2. `npm test -- harness/tests`
3. `npm run lint:docs`
4. `npm run lint:specs`
5. `npm run lint:evals`
6. `npm run generate:adr-catalog -- --check`
7. Review the diff for accidental application/product-skill changes, generated-file hand edits, stale baseline entries, placeholder Understanding in this spec and unchecked tasks.
8. Check every task in [tasks.md](tasks.md) only when its proof exists; complete [checklist.md](checklist.md). Set spec status to `In validation` before the gate, then `Implemented (YYYY-MM-DD)` only after all checks and tasks are complete.
9. Run `npm run gate`; if anything changes afterward, rerun the affected checks and gate so the stamp matches final HEAD.
10. Run `npm run feature:finish` from the feature worktree. It must record cost, merge into `develop`, run required tests and remove the worktree/branch. Return to the main checkout afterward.
11. Update `harness/state/STATE.md` through the normal lifecycle with a one-line result and follow-up pointer for vendored-skill pruning/transcript evals. If that final state update occurs on `develop`, follow the existing state-editing convention and keep the tree clean.

If a check fails, use `flow-debug`; do not bypass the gate, add baseline debt to silence a new violation, force-remove a worktree, push, or use `--no-verify`.

## Done definition

The feature is done only when all FRs have their mapped AC evidence, all tasks are checked, the mandatory review artifact has no unresolved blocking finding, the gate stamp matches HEAD, and the feature has been merged and cleaned up by `feature:finish`. Merely committing these instructions on a branch is not completion.
