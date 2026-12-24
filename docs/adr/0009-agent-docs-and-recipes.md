---
id: "0009"
title: "Agent documentation, recipes and doc lints"
status: active
date: "2026-10-01"
amendedBy: ["0035"]
---

# ADR 0009 — Agent documentation, recipes and doc lints

## Rule

Agent-facing documentation lives in six topic files in `harness/docs/`, plus a short pointer-style `AGENTS.md` and the generated `DESIGN-TOKENS.md`. Do not add a seventh topic file.

| File | Answers |
|---|---|
| `ARCHITECTURE.md` | How is this wired at runtime? |
| `ABSTRACTIONS.md` | What is this thing, and does it already exist? |
| `DESIGN.md` | What should this look and feel like, and how does feedback behave? |
| `TESTING.md` | How do I prove it works? |
| `WORKFLOW.md` | How do I set up, branch and ship? |
| `RECIPES.md` | How do I add an X? |

1. A new concern belongs inside one of the six topic docs. If it fits none, that needs an ADR.
2. `AGENTS.md` does not restate its references: checklist, one-line invariants, where-new-code-goes, reference table.
3. Reference docs carry no history: no dated status lines, phase plans, violation inventories or change logs. Decisions go in `docs/adr/`; a reference doc states only what is currently true.
4. Flows, lifecycles and pipelines are mermaid diagrams, not prose or ASCII art.
5. Per-harness instruction files (when a host requires one) only point at `AGENTS.md`.
6. `DESIGN.md` section numbers are stable; source comments reference e.g. **§7 Components** by number.
7. Each reference doc opens with a section index (TOC) listing its stable heading names, and `AGENTS.md` points to `doc § section`, not whole files.
8. Scoped (per-directory) `AGENTS.md` files are not adopted.
9. The ADR template and status legend are defined in `docs/adr/README.md`.
10. `harness/docs/RECIPES.md` answers "how do I add an X?": per recurring task, the files to touch in order, one golden example that exists in the repo, the test to write and the gate that checks it. `AGENTS.md`'s "Recipes index" links into it; a new recurring task gets a recipe, not a paragraph in `AGENTS.md`.
11. `harness/docs/DESIGN-TOKENS.md` is generated in full by `npm run generate:design-tokens` and is never edited or pre-loaded. `DESIGN.md` keeps the usage rules and links to it.
12. `AGENTS.md` lists invariants in two groups: **Enforced** (with the lint script and rule id that fails) and **Not yet enforced** (review only). A rule moves to Enforced only when a script checks it.
13. Agent guidance only points at things that exist: `npm run lint:docs` (`harness/checks/lint-docs.js`, in `lint:all`) fails on an inline-code path, a `FILE.md § Section` pointer, a relative link, an inline `npm run` script name or an inline `node` script path that doesn't resolve across `AGENTS.md`, `harness/docs/*.md`, `docs/adr/`, `specs/` (including each spec's acceptance folder), the Flow skills under `.agents/skills/` and dogfood copies under `.opencode/skills/` (upstream Spec Kit skills are skipped). Fenced code is skipped; deliberate references to retired or future paths carry `<!-- lint-docs-ignore -->`.
14. Every spec declares `**Workflow**: spec-kit | mockup-frames | record` and uses one status set (`Draft`, `In progress`, `In validation`, `Implemented (YYYY-MM-DD)`, `Superseded`); `npm run lint:specs` enforces the marker, statuses, tracked mockup paths, no `tmp/` paths and spec-kit FR/AC/task traceability, including checked tasks before `Implemented`. `lint:acceptance` validates frame/menu mockup metadata and evidence; `lint:evals` validates the tracked agent eval task bank.
15. Flow-owned development skills live once under `.agents/skills/<name>/SKILL.md` for cross-agent portability (ADR 0035); `.opencode/skills/` holds only the generated dogfood copies of bundled product skills.

## Enforcement

`npm run lint:docs`, `npm run lint:specs`, `npm run lint:acceptance`, `npm run lint:evals`, `npm run lint:design-tokens-doc` (all in `lint:all`); Jest `harness/tests/lintDocs.test.ts`, `lintSpecs.test.ts`, `acceptance.test.ts`, `agentEval.test.ts`, `designTokensDoc.test.ts`. The structural rules are review only.

## Why

With topic-named files and no routing axis, an agent had no deterministic way to pick a doc, and snapshot reports read as current rules. Two axes (runtime, pattern, look, proof, process) make routing unambiguous, and section-level pointers keep the always-loaded `AGENTS.md` small. Independent agents still produced different shapes for the same task because guidance described patterns but not steps, and 15 pointers had silently gone stale (moved components, deleted files, a renamed product, "planned" items that shipped). Recipes with golden examples make the shape copyable; lints make stale pointers fail the gate instead of misleading the next agent. Moving the generated token lines out of `DESIGN.md` keeps the design rules readable.

## Consequences

- Renaming or splitting any topic doc breaks inbound references (`harness/checks/lint-design-tokens.js`, ADR 0004, `src/` comments); update them in the same commit.
- History exists only in git and `docs/adr/`.

## Alternatives rejected

- Keep topic-named files and only trim: preserves the routing ambiguity.
- One large `AGENTS.md`: pays the full token cost on every task.
- Archive snapshot reports in-repo: they get cited as current; git is the archive.
- Recipes inside `ABSTRACTIONS.md`: mixes "what exists" with "how to add one" and makes it the longest doc.

