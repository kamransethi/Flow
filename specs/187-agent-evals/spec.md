# Feature Specification: agent eval suite

**Spec**: `187-agent-evals`
**Mockup**: `(manual)`
**Created**: 2026-12-20
**Status**: Implemented (2026-12-20)
**Workflow**: record

## Sections

- Problem
- Method
- Findings
- Outcome
- Files

## Problem

The harness had strong deterministic regression graders for app behaviour and
guardrail lints, but no tracked evaluation of its own agent promises
(`AGENTS.md`, `harness/docs/`, skills). The one CLI evaluation lived in
untracked scratch and was not reproducible.

## Method

Track a small task bank under `harness/evals/tasks/` seeded from real failures:
artifact placement under `specs/`, specs/plan/tasks traceability, docs-only
negative cases, test-layer expectations, no tmp scratch refs and no unnecessary
specs/dependencies. Grade with code-based outcome checks first; run trials in
isolated worktrees with transcripts saved; compute pass@1/pass@k/pass^k. A
rubric judge is optional (`FLOW_EVAL_JUDGE_CMD`) and calibrated separately.

## Findings

The suite's own `check` command and `harness/tests/agentEval.test.ts` validate
every task definition and grader behavior against fixtures (including a fake
agent trial in a temporary git repository). Full agent trials are not run by
the gate; they are an explicit `npm run eval:agent -- run` activity whose
results/transcripts live in `specs/187-agent-evals/runs/`.

## Outcome

Implemented `harness/evals/` (tasks, rubrics, README), `harness/lib/agentEval.js`
and `harness/bin/agent-eval.js` (`npm run eval:agent`). Seed tasks cover
spec-kit scaffolding, mockup copy, docs-only/typo/refactor negative cases,
unit-test and helper tasks, docs pointers and no-tmp artifact placement.

## Files

| File | Role |
| --- | --- |
| `harness/evals/README.md` | Eval model, usage, check types and maintenance rules |
| `harness/evals/tasks/` | Tracked seed task definitions |
| `harness/evals/rubrics/spec-quality.md` | Optional model-judge rubric |
| `harness/lib/agentEval.js` | Task validation, changed-path logic, checks, grading, pass metrics, judge parsing |
| `harness/bin/agent-eval.js` | `list`/`check`/`grade`/`run` CLI with isolated worktrees and transcripts |
| `harness/tests/agentEval.test.ts` | Fixture tests for checks, metrics, judge parsing, tasks and CLI |
