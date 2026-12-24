---
id: "0025"
title: "Tracked spec lifecycle and agent eval suite"
status: active
date: "2026-12-20"
amends: ["0019"]
related: ["0009"]
---

# ADR 0025 — Tracked spec lifecycle and agent eval suite

## Rule

Specs and their intermediate artifacts are tracked under `specs/<NNN>-<name>/`;
only logs, caches and worktree scratch go in `tmp`.

- **One durable home.** `specs/<NNN>-<name>/` holds `spec.md`, `plan.md`,
  `tasks.md`, `checklist.md`, mockup HTML, research notes, evaluation reports
  and sample artifacts. `npm run spec:new -- <name>` scaffolds the spec-kit
  files with numbered `FR-###`/`AC-###` ids and tasks; `npm run mockup:new` copies
  the mockup HTML into the spec folder and never records a path outside
  `specs/`. Historic lost mockups use `(not retained)`.
- **Enforced traceability.** Every spec declares `**Workflow**: spec-kit |
  mockup-frames | record`. `harness/checks/lint-specs.js` rejects tmp scratch
  paths in tracked specs, missing/outside mockup paths, missing `plan.md`,
  `tasks.md` or `checklist.md` for spec-kit specs, untraceable FR/AC/task ids,
  duplicate requirement ids and unchecked tasks on an `Implemented` spec.
  `harness/lib/acceptance.js` and `lint-acceptance.js` require mockup metadata
  under `specs/` (or `(manual)`/`(not retained)`) and manifest agreement.
  `lint-docs` resolves inline paths, sections, links, inline `npm run` script
  names and inline `node` scripts across guidance, ADRs, specs and acceptance
  checklists.
- **Agent eval suite.** `harness/evals/` holds tracked JSON task definitions,
  rubrics and a README. `harness/lib/agentEval.js` validates tasks, runs
  outcome checks, summarizes pass@1/pass@k/pass^k and parses rubric judge
  output; `harness/bin/agent-eval.js` (`npm run eval:agent`) runs isolated
  worktree trials, captures transcripts and writes results/report under
  `specs/187-agent-evals/runs/`. Grade produced outcomes, not exact tool
  sequences; read transcripts before trusting scores; keep capability and
  regression tasks separate.

## Enforcement

`harness/tests/specNew.test.ts`, `harness/tests/agentEval.test.ts`,
`harness/tests/lintSpecs.test.ts`, `harness/tests/lintDocs.test.ts`,
`harness/tests/acceptance.test.ts`; `lint:specs`, `lint:docs`,
`lint:acceptance`, `lint:evals` in `npm run lint:all`; the fixture run test
validates the eval CLI, base pinning, judge wiring and metrics.

## Why

Untracked scratch lost approved mockups, evaluation notes and spike findings,
while guidance said specs were not tracked. Narrative specs without numbered
requirements, plans and tasks allowed implementation drift and self-reported
completion. The harness had strong app-behaviour regression tests but no
repeatable evaluation of its own agent promises; a tracked task bank with
code-based outcome checks, transcripts and pass metrics makes those promises
testable and keeps durable evidence in the repository.

## Consequences

- Agents create specs for feature/behaviour work and skip them for docs-,
  comment-, typo-only changes and behaviour-preserving refactors; the scaffold
  and lints enforce the boundary.
- Full agent eval trials are explicit `npm run eval:agent -- run` work, not part
  of the gate; the gate validates tasks and grader behavior with fixtures.
- Historic ADR reference lines with retired paths carry `lint-docs-ignore`
  markers; new paths in ADRs are checked by `lint:docs`.

## Alternatives rejected

- Keep `tmp/` for durable artifacts: already lost mockups and notes.
- Enforce the full Spec Kit scaffold on historical specs: would require
  rewriting implemented specs instead of guiding new work.
- Add an external eval framework dependency: Node, git worktrees and optional
  external agent/judge commands suffice for the tracked task bank.
