---
name: flow-assess
description: Evidence-first assessment before writing a non-trivial Flow spec — run GitHub Spec Kit's upstream assess stages as-is and use bounded DeepSeek subagents to prototype and score competing concepts before flow-build writes spec.md.
---

# flow-assess

Use before `flow-build` writes a spec for a non-trivial or ambiguous feature or behaviour change. Skip docs-, comment- and typo-only changes and changes that need no spec (`harness/docs/WORKFLOW.md § Spec lifecycle`). An assessment ends in a verdict, not in `spec.md`; Flow's spec lifecycle stays authoritative.

The upstream GitHub Spec Kit `assess` extension is installed under `.specify/` with stage skills at `.agents/skills/speckit-assess-*/SKILL.md`. Follow those stage skills as-is; never edit generated upstream files. Where an upstream stage says `/speckit-specify`, substitute Flow's `npm run spec:new -- <name>` handoff.

## Process

1. **Intake.** Invoke `/speckit-assess-intake` with the owner's idea and a short kebab-case slug. Reuse an existing `.specify/assessments/<slug>/` only after asking the owner; otherwise pick a fresh slug.
2. **Research.** Invoke `/speckit-assess-research slug=<slug>`. When an assumption decides viability, dispatch bounded DeepSeek subagents within the shared cap of three across the whole assessment, using the DeepSeek model available to OpenCode (for example `opencode-go/deepseek-v4.1-flash` when configured):
   - Give each subagent one falsifiable question, the concept boundary, the repo path, a 20-tool-call cap, no tracked-file edits, no nested agents and a report of at most 30 lines.
   - Prototype only in throwaway `tmp/assess/<slug>/<option>/`; never edit `src/`, `skills/` or tracked files.
   - Record the question, method, evidence, result and viability rating in `research.md`; leave raw prototypes untracked.
3. **Define.** Invoke `/speckit-assess-define slug=<slug>`. Confirm affected users, the problem, goals, non-goals, success metrics and the cost of doing nothing.
4. **Shape.** Invoke `/speckit-assess-shape slug=<slug>`. Prototype the riskiest two or three options from `concept.md` with bounded DeepSeek subagents within that same three-subagent budget when a code or UX spike would change the ranking. Record measured results and assumptions in `concept.md`, never as production code.
5. **Decide.** Invoke `/speckit-assess-decide slug=<slug>` and act on the verdict:
   - `go`: pass the decision's handoff summary to `flow-build`; create the Flow feature spec with `npm run spec:new -- <name>` and carry the goal, scope, constraints and chosen concept into `## Understanding` and `## Approaches considered`. Link the assessment artifacts from the spec. Do not run `/speckit-specify`; `npm run spec:new` replaces the upstream handoff.
   - `needs-clarification`: stop; report the blocking questions and the stage named in `decision.md`. Do not create a spec until a revised verdict is `go`.
   - `kill`: stop and report the decisive reason; keep the assessment artifacts as the record.

## Guardrails

- Assessment artifacts live only under `.specify/assessments/<slug>/`; prototypes stay in `tmp/assess/<slug>/<option>/`; no tracked source or product-skill edits.
- At most three prototype subagents total; every subagent names its model and stays inside its brief; no nested fan-out (`AGENTS.md § Token budget — subagents and workflows`).
- Assessment never replaces `spec:new`, the spec lints or the gate. A `go` assessment is not implementation approval.
