---
id: "0027"
title: "Superpowers discipline on the Flow harness"
status: active
date: "2026-12-21"
amends: ["0019"]
related: ["0009", "0018", "0025"]
---

# ADR 0027 — Superpowers discipline on the Flow harness

## Rule

The repository keeps its self-contained harness as the enforcement and record
authority and adapts selected Superpowers practices into Flow-owned skills.
Do not install the upstream plugin or add a second lifecycle.

- **Two layers.** Interaction discipline lives in `flow-build` (default
  interactive flow), `flow-debug` (defect work), `flow-review` (risky changes)
  and `.opencode/agents/flow-wave.md` (unattended waves). Proof and durable
  records stay with `harness/`, `AGENTS.md`, `specs/`, ADRs, gate stamps,
  acceptance evidence and evals.
- **Skill precedence.** `flow-build` remains the default entry. Defects and
  unexpected behaviour route through `flow-debug` for reproduction and
  root-cause isolation before a fix. UI work keeps the mandatory mockup and
  acceptance flow. Changes to `src/shared/`, `harness/`, `.opencode/agents/`
  or security/trust boundaries (including `src/editor/webviewShell.ts`,
  `src/core/graph/uvRuntime.ts`, `src/core/graph/diagramCli.ts`, CSP, auth,
  credential and secret handling) route through `flow-review` after focused
  implementation checks and before the gate/finish. Review never replaces the
  gate. Unattended waves receive only the exact-HEAD completion-proof rule,
  without questions, paraphrase or interactive review.
- **Understanding.** Every spec-kit spec carries `## Understanding` (goal,
  scope, assumptions/exclusions and the owner's confirmed paraphrase) and
  `## Approaches considered` (alternatives and the chosen approach). The
  scaffold prompts for both, and `harness/checks/lint-specs.js` rejects a
  missing, empty or placeholder Understanding. Only legacy spec paths listed
  in `harness/checks/baselines/spec-understanding-baseline.json` are exempt
  from that rule, the baseline never waives other spec rules, new specs are
  never exempt and a stale or invalid entry fails until removed.
- **Bounded review.** Mandatory paths get one bounded fresh reviewer with the
  spec/plan, exact diff and base SHA, connected files and focused test
  evidence; the reviewer reports findings and does not implement or spawn
  more agents. The owning spec retains `review.md` with scope/base, reviewer
  context, files inspected, findings by severity with `file:line`, resolutions,
  tests and residual risk. Critical or high findings involving correctness,
  security, data loss or broken contracts block completion until fixed and
  re-reviewed or explicitly dispositioned by the owner.
- **Eval evidence.** Artifact-based tasks under `harness/evals/tasks/` cover
  retained Understanding, debug reproduction records and review artifacts.
  They check produced files only: file presence cannot prove reproduction
  happened before a fix, and a written reviewer field cannot prove reviewer
  independence. Transcript grading and temporal-order checks are out of scope.
- **Documentation ownership.** `AGENTS.md` owns standing orders, invariants,
  routing and gate rules; `flow-build` owns the interactive sequence;
  `harness/docs/WORKFLOW.md` owns git/worktree/spec/release mechanics;
  `harness/README.md` owns the directory and lifecycle map;
  `harness/state/STATE.md` stays a short rolling handoff (at most 40 physical
  lines), not a changelog. Routers point to detail instead of retelling it.

## Enforcement

`harness/tests/specNew.test.ts` and `harness/tests/lintSpecs.test.ts` cover the
scaffold and Understanding baseline; `harness/tests/factorySkills.test.ts`
asserts the skill routing contracts statically; `harness/tests/agentEval.test.ts`
and `npm run lint:evals` validate eval tasks; `harness/tests/lintRatchetsDocs.test.ts`
asserts the live-tree docs/spec lints and state shape. `lint:specs`,
`lint:docs`, `lint:evals` and `npm run generate:adr-catalog -- --check` run in
`npm run lint:all`. `flow-review` artifact production and independent review
are instructional except for the artifact checks in the eval suite.

## Why

The Flow harness is mechanically stronger than the upstream skills pack
(guardrail lints, tracked specs, acceptance hashes, gate stamps, worktrees,
ADRs, state, cost and evals) but it was cognitively expensive and missed
three behaviours: an explicit paraphrase recorded in the spec, a systematic
debugging path, and a fresh-agent review for shared contracts, security
boundaries and the harness itself. Lifecycle explanations were also repeated
across guide documents while `STATE.md` grew into a changelog. Adapting the
selected practices inside existing commands and artifacts closes those gaps
without adding a runtime, dependency or competing lifecycle.

## Consequences

- Mandatory-path changes obtain one bounded fresh review before the gate and
  finish; this feature itself needs one review artifact, and the reviewer does
  not spawn another reviewer.
- Existing spec-kit specs listed in the Understanding baseline stay exempt
  only until backfilled; backfilling makes the entry stale until removed.
- Artifact evals show that the expected records exist with the required
  content, not that a conversation was high quality or that a reviewer was
  truly independent; a review artifact is evidence of the recorded review,
  not cryptographic proof.
- Flow-owned skills stay outside `skills-lock.json` so `lint:docs` scans their
  path references and commands.

## Alternatives rejected

- Install the upstream Superpowers plugin as a dependency: external runtime
  and a second set of artifacts instead of the repo harness.
- Wholesale migration to the Superpowers framework: discards the stronger
  Flow gate, tracking and acceptance machinery.
- Routine subagent-per-task implementation: raises cost quadratically and
  conflicts with the existing token-budget rules.
- Mandatory review on every change: review effort belongs on shared
  contracts, security boundaries, the harness and agent instructions.
- Transcript grading and automatic temporal-order or reviewer-independence
  checks in this feature: the eval suite grades produced artifacts and stays
  honest about what those checks prove.
- Delete generic vendored skills in this diff: pruning is a separate,
  reviewable follow-up feature.
