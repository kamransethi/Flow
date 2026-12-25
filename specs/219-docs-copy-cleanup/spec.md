# Feature Specification: docs-copy-cleanup

**Spec**: `219-docs-copy-cleanup`
**Mockup**: `(manual)`
**Created**: 2026-12-25
**Status**: Implemented (2026-12-25)
**Workflow**: spec-kit

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: Remove AI-slop writing patterns from the Flow docs site copy using the `stop-slop` skill, installed globally at `~/.config/opencode/skills/stop-slop`.
- **Scope**: User-facing prose in `docs/site/.vitepress/theme/FlowHome.vue`, `DocsHome.vue`, `InstallCommand.vue`, `config.mts`, `docs/site/index.md` and the Markdown pages under `docs/site/`.
- **Assumptions / exclusions**: Meaning and technical claims stay the same; no layout, theme or media changes. The skill installation lives in the user's global config, not the repository.
- **Confirmed paraphrase**: The owner asked to install the `stop-slop` skill globally and apply it to the docs site to remove AI-slop phrases such as "Your files belong to you, not to an app."

## Approaches considered

- **Option 1**: Edit only the example phrase the owner named.
- **Option 2**: Review every user-facing site string with the stop-slop rules and rewrite binary contrasts, negative listings, filler, em dashes, repeated "real/every" emphasis and catchy fragments.
- **Chosen**: Option 2. The site had the same patterns across the landing page, docs home and several guide intros.

## Problem

The rewritten docs site used marketing-style constructions that read as machine-written: binary contrasts, punchy fragments, repeated emphasis words and em dashes. The owner wants plain, direct copy throughout the site.

## User scenarios

- As a visitor, I want the landing page to state what Flow does in plain language.
- As a reader, I want each guide intro to describe behavior directly without rhetorical setups or filler.

## Requirements

- **FR-001**: Install the `stop-slop` skill (with its references) under the global OpenCode skills directory.
- **FR-002**: Rewrite user-facing prose in `docs/site/` to remove binary contrasts, negative listings, dramatic fragments, filler intensifiers, em dashes and vague marketing claims while keeping feature facts, routes and setup behavior unchanged.

## Clarifications

- None.

## Acceptance criteria

- **AC-001** (FR-001): `~/.config/opencode/skills/stop-slop/SKILL.md` and its reference files exist.
- **AC-002** (FR-002): Every edited site string states its point directly, and `npm run docs:build` succeeds with no dead links.

## Out of scope

- Layout, theme, screenshot or video changes.
- Rewriting repository docs, README, CHANGELOG or spec prose outside `docs/site/`.

## Testing

- Layer: documentation/build check with browser preview review (`harness/docs/TESTING.md § Which layer verifies your change?`).
- Proof: confirm the installed skill files; run `npm run docs:build`, `npm run lint:docs`, `npm run lint:specs`; inspect the rebuilt landing and docs pages.
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `docs/site/.vitepress/theme/FlowHome.vue` | Landing page copy |
| `docs/site/.vitepress/theme/DocsHome.vue` | Docs home copy |
| `docs/site/.vitepress/theme/InstallCommand.vue` | Install script note copy |
| `docs/site/.vitepress/config.mts`, `docs/site/index.md` | Footer and site title copy |
| `docs/site/01.start/*`, `02.writing/*`, `03.diagrams/*`, `04.ai/*`, `05.knowledge/*`, `06.integrations/*`, `07.reference/*`, `10.releases/*` | Guide and reference prose |
| `specs/219-docs-copy-cleanup/*` | Spec, plan, tasks, checklist and cost row |
