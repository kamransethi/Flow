# Feature Specification: roadmap

**Spec**: `269-roadmap`
**Mockup**: `(manual)`
**Created**: 2026-12-30
**Status**: Implemented (2026-12-30)
**Workflow**: spec-kit
**Surfaces**: none (internal, repository Markdown document only)
**Default state**: No product or runtime behavior changes; adds `ROADMAP.md`.
**Visual evidence**: none (no UI, documentation-only change)
**Distinct from**: specs in `specs/` by being a single evidence-indexed public roadmap with no product behavior change.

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

- **Goal**: add a public `ROADMAP.md` that states what Flow is, the held launch gate, the current release line, evidenced Next/Later directions, non-goals and how the roadmap is maintained, with every claim linked to a spec, doc, ADR or changelog entry.
- **Scope**: one root `ROADMAP.md` plus this record; neutral public examples only, launch explicitly held pending Kamran's hand-test and exact publish approval, no dates/versions/commitments beyond evidence.
- **Assumptions / exclusions**: documentation only; no product, build, release, publish or post; no private paths, machine names or credentials; no change to `harness/state/STATE.md` (curated on develop only).
- **Confirmed paraphrase**: Kamran (2026-12-30 22:06 EST): draft and put ROADMAP.md in the repo, index it for FlowIntel, and report when ready for the call; use FlowIntel before writing each section.

## Approaches considered

- **Option 1**: concatenate specs and changelog. Rejected: stale and unmaintainable.
- **Option 2**: one scannable evidence-indexed roadmap with links per item plus a short maintenance section. Chosen: smallest complete public document, every claim traceable.

## Problem

There is no single public overview of Flow's current launch state, queued work and evidenced later directions.

## User scenarios

- As a reader, I can open `ROADMAP.md` and see what Flow is, that launch is held, what is next and which spec/doc backs each claim.
- As a maintainer, I can update one linked item at feature finish without rewriting a long document.

## Requirements

- **FR-001**: `ROADMAP.md` covers What Flow is, Now (launch gate held, current release line), Next, Later, Principles/non-goals and how the roadmap is maintained.
- **FR-002**: Every roadmap item cites a spec, doc, ADR or changelog entry; launch is plainly stated as held pending Kamran's hand-test and exact publish approval; public text contains neutral examples and no machine or private paths.

## Clarifications

- None.

## Acceptance criteria

- **AC-001** (Journey, FR-001): `ROADMAP.md` exists at repo root with all six sections and the held-launch statement.
- **AC-002** (FR-002): all linked paths resolve and the document passes `npm run lint:docs`, `npm run lint:specs`, `npm run lint:acceptance`, `npm run lint:evals`, `npm run lint:adr-catalog` and `npm run test:harness`.

## Out of scope

- Product changes, version bumps, changelog edits, publishing or release.
- Indexing config (handled in the private ops repository).

## Testing

- Layer: documentation tier from `harness/config/validation.json`.
- Proof: `npm run gate` runs the documentation tier (doc lints + harness Jest).

## Files

| File | Role |
| --- | --- |
| `ROADMAP.md` | Public evidence-indexed roadmap |
| `specs/269-roadmap/*.md` | Spec, plan, tasks and checklist for this change |
