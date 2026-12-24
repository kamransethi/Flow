---
id: "0035"
title: "Assess First Spec Writing"
status: active
date: 2026-12-22
amends: ["0009", "0019", "0029"]
related: ["0025"]
---

# ADR 0035 — Assess First Spec Writing

## Rule

Non-trivial feature work starts with GitHub Spec Kit's upstream `assess` extension, used as-is, before a spec is written.

- The assessment stages are `intake → research → define → shape → decide`; a `go` verdict hands off to the existing `spec:new` lifecycle.
- Assessment artifacts live under `.specify/assessments/<slug>/`; feature specs, plans, tasks and acceptance evidence remain in `specs/<NNN>-<name>/`.
- A Flow-owned `flow-assess` skill orchestrates the upstream stages and may dispatch bounded DeepSeek subagents to prototype competing concepts and gather viability evidence.
- Flow development skills live in `.agents/skills/` so other coding agents can reuse them; the OpenCode-only `flow-wave` runner stays in `.opencode/agents/`, and `.opencode/skills/` keeps only generated dogfood copies of bundled product skills.
- GitHub Spec Kit's generic integration (Python scripts) and its upstream `assess` extension are tracked under `.specify/` and `.agents/skills/speckit-*` and used without local modification.

## Enforcement

Review only for the assess-first judgment. `harness/tests/factorySkills.test.ts` asserts the skill homes, upstream assess artifacts, `.ignore`/`.vscodeignore` entries and `flow-assess` wiring; `lint:docs` scans Flow skills under `.agents/skills/` and skips upstream Spec Kit-generated skills; `specify integration status --json` reports the managed `.specify/` files intact; a smoke assessment must write only under `.specify/assessments/<slug>/`.

## Why

Flow already uses the GitHub Spec Kit shape for `spec.md`, `plan.md`, `tasks.md` and `checklist.md`. The upstream `assess` extension supplies exactly the missing pre-spec step — evidence-backed research, concept shaping and a `go / needs-clarification / kill` decision — without a bespoke engine. DeepSeek subagents give cheap, bounded prototyping during the research and shape stages, and `.agents/skills/` is the portable skills home OpenCode, VS Code agents, Antigravity and other coding agents can read.

## Consequences

- `AGENTS.md` and `harness/docs/WORKFLOW.md` must point to the new assessment home and skill location.
- `.ignore` needs `!.specify/` and `!.specify/**` so hidden assessment artifacts are discoverable; `.vscodeignore` excludes `.agents/`, `.specify/` and `.ignore` from the packaged extension.
- Assessment is a pre-feature record type, not a second feature spec home; ADR 0029's one-home rule still governs feature artifacts.
- No application code, gate level or release process changes.

## Alternatives rejected

- Build a bespoke in-repo assessor: duplicates an upstream extension the repository already follows.
- Install Superpowers brainstorming: rejected by ADR 0027 and weaker on evidence-backed viability.
- Keep development skills in `.opencode/skills/`: not portable to other coding agents.
