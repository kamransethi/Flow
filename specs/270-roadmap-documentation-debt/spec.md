# Feature Specification: roadmap-documentation-debt

**Spec**: `270-roadmap-documentation-debt`
**Mockup**: `(manual)`
**Created**: 2026-12-30
**Status**: Implemented (2026-12-30)
**Workflow**: spec-kit
**Surfaces**: none (internal, repository Markdown document only)
**Default state**: No product or runtime behavior changes; adds a documentation-debt track to `ROADMAP.md`.
**Visual evidence**: none (no UI, documentation-only change)
**Distinct from**: spec 269-roadmap by adding the documentation-debt / explain-itself track to `ROADMAP.md` without changing the rest of the roadmap or product behavior.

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

- **Goal**: add a documentation-debt / explain-itself track to `ROADMAP.md` covering the gaps FlowIntel found in owner-call questions (fonts, themes, capability-registry completeness) and the rule that an unanswered question becomes a documentation task.
- **Scope**: `ROADMAP.md` plus this spec record; re-verify each item against FlowIntel MCP and repository source before writing; neutral public examples only, no machine names, private paths or customer examples.
- **Assumptions / exclusions**: documentation only; no product, build, release, publish, new font/theme documentation pages, capability-registry edits or private operations config changes in this change.
- **Confirmed paraphrase**: Kamran (2026-12-30 22:12 EST): document more in the roadmap as we move forward; ensure `ROADMAP.md` on `develop` carries a documentation-debt / explain-itself track with the verified fonts, themes, capability-registry and unanswered-question rule items.

## Approaches considered

- **Option 1**: edit the existing roadmap items only. Rejected: no existing item owns documentation debt, and burying it loses the rule and evidence links.
- **Option 2**: add one dedicated track section with one bullet per gap plus the rule, each linked to tracked evidence. Chosen: smallest complete public record that is easy to update as gaps close.

## Problem

FlowIntel answers only as well as the repository explains itself. Owner-call questions scored 10/11 top-3 on 2026-12-30 because fonts lack a user-facing list and indexed enum, themes lack a complete user-facing preset list, DOCX/Word export lacks a capability-registry entry, and there is no public roadmap record of the rule that an unanswered question becomes a documentation task.

## User scenarios

- As a maintainer, I can open `ROADMAP.md` and see the documentation debt tracked with evidence for each gap.
- As an agent, I can follow the rule when FlowIntel cannot answer a question: write the doc or registry entry, index it, and add the question to the golden gate.

## Requirements

- **FR-001**: `ROADMAP.md` carries a documentation-debt / explain-itself track covering fonts, themes, capability-registry completeness (DOCX/Word export) and the unanswered-question rule.
- **FR-002**: every tracked item cites resolving spec, doc, ADR or source evidence and names the 11-question, 10/11 top-3 owner-call golden result; public text uses neutral examples and no machine names, private paths or customer examples.

## Clarifications

- None.

## Acceptance criteria

- **AC-001** (Journey, FR-001): `ROADMAP.md` has the documentation-debt section with all four items and the rule.
- **AC-002** (FR-002): all added links and paths resolve; the documentation-tier gate passes (`lint:docs`, `lint:specs`, `lint:acceptance`, `lint:evals`, `lint:adr-catalog`, `test:harness`).
- **AC-003** (FR-002): each item was re-verified with FlowIntel MCP and repository source before writing; the pre-write index SHA and findings are recorded in this spec. Post-landing, a roadmap/documentation query returns the new section with indexed SHA equal to `origin/develop`, and the golden gate shows no regression.

## Out of scope

- Product changes, version bumps, changelog edits, publishing or release.
- Writing the missing font/theme docs, editing the capability registry, or changing private FlowIntel operations files in this change.

## Testing

- Layer: documentation tier from `harness/config/validation.json`.
- Proof: `npm run gate` runs the documentation tier (doc lints + harness Jest).
- Pre-write re-verification: FlowIntel MCP at indexed `develop` SHA `b6f209e76ecdd199ef3a74ce4ffde552b7f8a880` — fonts query surfaced only ADR 0004/DESIGN § 3 and no user-facing list (the enum is in `package.json` and source settings; code search finds `settingsRegistry.ts`/`fontStacks.ts`); themes query surfaced the partial theme docs page plus specs 001/208 and ADR 0036; DOCX query surfaced export docs and ADR 0014 but capability search had no DOCX export entry; owner-call golden category has 11 questions at 10/11 top-3.
- Post-landing: refresh the FlowIntel index, run a roadmap/documentation query and the golden gate, and record the numbers.

## Files

| File | Role |
| --- | --- |
| `ROADMAP.md` | Add the documentation-debt / explain-itself track |
| `specs/270-roadmap-documentation-debt/*.md` | Spec, plan, tasks and checklist for this change |
| `harness/state/handoffs/2026-12-30-roadmap-documentation-debt.md` | Session handoff |
