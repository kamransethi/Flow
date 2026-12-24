# Feature Specification: harness specs and eval framework

**Spec**: `185-harness-specs-evals`
**Mockup**: `(manual)`
**Created**: 2026-12-20
**Status**: Implemented (2026-12-20)
**Workflow**: spec-kit

## Sections

- Understanding
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

The owner wanted durable feature records and a validated agent-behaviour
evaluation suite: specs, plans, tasks, mockup HTML, research notes and
evaluation reports tracked under `specs/` instead of gitignored scratch, with a
lean enforced spec-kit workflow, plus a tracked `harness/evals/` task bank
runnable through `npm run eval:agent`.

- **Goal**: make `specs/<NNN>-<name>/` the one tracked home for feature artifacts, scaffold it with `spec:new` and `mockup:new`, enforce it with `lint:specs`, `lint:acceptance` and `lint:docs`, and add tracked agent evals validated by `lint:evals`.
- **Scope**: the spec scaffold and lints, the eval task bank with grader and runner, documentation updates, and migration of the existing empty spec folders; no application code changes.
- **Assumptions / exclusions**: docs-, comment- and typo-only changes and behaviour-preserving refactors skip specs; agent trials run only on an explicit `npm run eval:agent -- run`, not in the gate.
- **Confirmed paraphrase**: give Flow a tracked, enforced spec lifecycle and an honest agent evaluation suite without making routine work heavier.

## Problem

Durable intermediate artifacts (mockup HTML, evaluation notes, spike notes)
were living in gitignored scratch and were lost, while harness docs said specs
were untracked. The spec workflow lacked Spec Kit-style numbered requirements,
plans, tasks and traceability, and the harness had no tracked agent-behavior
evaluation suite beyond ad-hoc manual testing.

## User scenarios

- An agent or owner creates a feature spec and gets tracked `spec.md`,
  `plan.md`, `tasks.md` and checklist under `specs/<NNN>-<name>/`.
- A mockup is registered through `mockup:new`; its HTML is copied into the
  spec folder and every tracked spec/acceptance record points at a tracked
  path or explicitly `(not retained)`.
- A docs-only/typo/refactor task skips specs; a feature/behaviour task uses
  spec-kit FR/AC/tasks traceability.
- An owner runs `npm run eval:agent` to validate tasks, grade a tree, or run
  isolated agent trials with transcripts and pass@k/pass^k metrics.

## Requirements

- **FR-001**: Durable artifacts (specs, plans, tasks, mockup HTML, research
  notes, evaluation reports, sample artifacts) are tracked under
  `specs/<NNN>-<name>/`. `mockup:new` copies mockup HTML into the spec folder;
  existing specs/acceptance checklists have no tmp scratch references; lost
  historic mockups are marked `(not retained)`.
- **FR-002**: `lint:specs` requires a `**Workflow**: spec-kit | mockup-frames |
  record` marker, validates status lines, rejects tmp scratch path references
  in tracked spec text, requires `**Mockup**` paths to exist under `specs/`
  (or be `(manual)`/`(not retained)`), requires `## Frame requirements` for
  mockup-frames specs, and for spec-kit specs requires `plan.md`, `tasks.md`,
  `checklist.md`, numbered FR/AC traceability (no duplicate ids), task-line
  coverage of every FR/AC and checked tasks before `Implemented`.
  `lint:acceptance` validates Mockup metadata under `specs/`, no traversal,
  existence and manifest agreement.
- **FR-003**: `npm run spec:new -- <name>` scaffolds
  `specs/<NNN>-<name>/{spec.md,plan.md,tasks.md,checklist.md}` from templates
  with numbered FR/AC tasks; an optional `--mockup`/`--html` copies the mockup
  into the new folder; bad input leaves no folder.
- **FR-004**: `AGENTS.md`, `harness/docs/WORKFLOW.md § Spec lifecycle`,
  `ACCEPTANCE.md`, `harness/README.md` and the `flow-build` skill describe the
  tracked spec lifecycle and artifact boundary. `lint:docs` also scans
  `docs/adr`, specs (including each spec's acceptance folder) and validates
  `npm run` script names and inline `node` script paths; stale
  command/pointer text is fixed.
- **FR-005**: A tracked agent eval suite lives in `harness/evals/` (README,
  task definitions with required `reference` solutions, rubric) with
  `harness/lib/agentEval.js` and `harness/bin/agent-eval.js`
  (`npm run eval:agent`, `lint:evals` in `lint:all`) supporting `list`, `check`,
  `grade` and `run`. `run` pins the base to a commit SHA, isolates each trial in
  a detached worktree, capture prompts/transcripts/produced changes, grades
  outcome checks, invokes an optional rubric judge once per rubric dimension
  with the produced files, writes `results.json`/`report.md` with unbiased
  pass@1/pass@k/pass^k metrics and exits non-zero on trial/judge errors or
  failed regression trials.
- **FR-006**: The headless CLI evaluation and CLI spike notes are migrated into
  `specs/186-cli-evaluation/`; this feature's tasks are checked and
  `npm run gate` is green before merge.

## Clarifications

- None. Handoff/logs remain transient scratch for job mechanics; any artifact a
  later session or reviewer needs is tracked under the owning spec folder.

## Acceptance criteria

- **AC-001** (FR-001): `mockup:new` copies a mockup into `specs/<NNN>-<name>/`;
  spec folders 181–184 and their acceptance metadata contain no tmp scratch
  references and `specs/186-cli-evaluation/` holds the migrated evaluation/spike notes;
  `lint:specs`/`lint:acceptance` pass on the real tree.
- **AC-002** (FR-002): `harness/tests/lintSpecs.test.ts` and
  `harness/tests/acceptance.test.ts` cover workflow markers, tmp refs, mockup
  path traversal/existence, FR/AC/task traceability, duplicate ids, Implemented
  unchecked tasks, spec-kit scaffolding and mockup manifest drift, and pass.
- **AC-003** (FR-003): `harness/tests/specNew.test.ts` covers scaffold
  contents, mockup copy, CLI run and missing-mockup rollback, and passes.
- **AC-004** (FR-004): `lint:docs` passes on the real tree including
  specs/acceptance/both ADR folders and `npm run`/`node` script validation;
  `harness/tests/lintDocs.test.ts` covers missing scripts and expanded scan
  targets, and passes.
- **AC-005** (FR-005): `harness/tests/agentEval.test.ts` covers task validation
  including `reference`, outcome checks, changed paths, metrics, judge parsing,
  per-dimension judge wiring, CLI grade/list/run, the real task bank and an
  isolated fake-agent committed-change multi-trial run producing
  results/report/transcripts, and passes; `npm run lint:evals` reports OK.
- **AC-006** (FR-006): `specs/186-cli-evaluation/{spec.md,evaluation.md,spike-notes.md}`
  exist and are tracked; all tasks below are checked and `npm run gate` is
  green on the feature commit.

## Out of scope

- No external eval SaaS (Harbor/Braintrust/LangSmith) or new runtime
  dependencies; the eval suite uses Node, git worktrees and optional external
  judge/agent commands.
- No live full-suite agent trial run in the gate; only deterministic grader
  fixtures and task validation run in Jest. Full trials are explicit
  `npm run eval:agent -- run` work.

## Testing

- `npx jest harness/tests/lintSpecs.test.ts harness/tests/lintDocs.test.ts harness/tests/acceptance.test.ts harness/tests/specNew.test.ts harness/tests/agentEval.test.ts`
- `npm run lint:specs`, `npm run lint:docs`, `npm run lint:acceptance`, `npm run eval:agent -- check`
- `npm run gate`

## Files

| File | Role |
| --- | --- |
| `harness/lib/specs.js` | Spec workflow helpers, mockup copy, scaffolds |
| `harness/bin/spec-new.js` | `spec:new` CLI |
| `harness/checks/lint-specs.js`, `harness/checks/lint-docs.js` | Expanded guardrails |
| `harness/lib/acceptance.js` | Copies mockup into specs and validates metadata paths |
| `harness/lib/agentEval.js`, `harness/bin/agent-eval.js` | Agent eval suite |
| `harness/evals/` | Task bank, rubric and suite README |
| Spec folders 181–184, 186 and 187 | Migrated metadata and records |
