# Feature Specification: roadmap-semantic-verdict

**Spec**: `271-roadmap-semantic-verdict`
**Mockup**: `(manual)`
**Created**: 2026-12-30
**Status**: Implemented (2026-12-30)
**Workflow**: spec-kit
**Surfaces**: none (internal, repository Markdown document only)
**Default state**: No product or runtime behavior changes; adds one Later item to `ROADMAP.md` for built-in semantic search's missing not-found verdict.
**Visual evidence**: none (no UI, documentation-only change)
**Distinct from**: spec 270-roadmap-documentation-debt by recording the built-in semantic search not-found verdict as a Later direction instead of documentation-debt gaps, without changing product behavior.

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

- **Goal**: record built-in semantic search's missing not-found verdict as one Later item in `ROADMAP.md`, citing spec 165 and `src/core/graph/queries/semantic.ts`.
- **Scope**: `ROADMAP.md` plus this spec record and session handoff; re-check the landed roadmap including the documentation-debt track; neutral public wording only, no machine names or private paths.
- **Assumptions / exclusions**: documentation only; no product, index-config, capability-registry, release or publish changes, and no fix queued now.
- **Confirmed paraphrase**: Kamran (2026-12-30 22:15 EST) chose "just note it in the roadmap for now" over queueing the fix.

## Approaches considered

- **Option 1**: queue and implement a similarity threshold and verdict now. Rejected: the owner chose to note it only.
- **Option 2**: add one Later bullet citing spec 165 and the current source, with the expected calibrated `found`/`weak`/`not_found` design. Chosen: smallest complete record with evidence.

## Problem

Built-in semantic search (spec 165) has no similarity threshold or not-found verdict. `topK` sorts dot products and slices `k`, and vector-plus-FTS fusion returns a reciprocal-rank-fusion score rather than absolute cosine similarity. With a non-empty index it always returns up to `limit` results, so an agent asking about a topic absent from the workspace can get confident-looking nearest neighbours.

## User scenarios

- As a maintainer, I can open `ROADMAP.md` and see the semantic search not-found verdict tracked as a Later direction with its evidence.
- As a future implementer, I can follow the item to return best cosine plus a calibrated `found`/`weak`/`not_found` verdict, mirroring FlowIntel's verdict design once proven.

## Requirements

- **FR-001**: `ROADMAP.md` Later carries one item for semantic search's not-found verdict: return best cosine plus a calibrated `found`/`weak`/`not_found` verdict, mirror FlowIntel's verdict design once proven, citing spec 165 and `src/core/graph/queries/semantic.ts`.
- **FR-002**: the item uses neutral public wording with no machine names, private paths or customer examples, and no code, product, release or publish behavior changes.
- **FR-003**: the existing roadmap is checked first, and after landing a FlowIntel roadmap query returns the new item at indexed SHA equal to `origin/develop`.

## Clarifications

- None.

## Acceptance criteria

- **AC-001** (Journey, FR-001): `ROADMAP.md` Later contains exactly one new semantic search not-found verdict item naming best cosine, calibrated `found`/`weak`/`not_found`, mirroring FlowIntel once proven, spec 165 and `src/core/graph/queries/semantic.ts`.
- **AC-002** (FR-002): the documentation-tier gate passes (`lint:docs`, `lint:specs`, `lint:acceptance`, `lint:evals`, `lint:adr-catalog`, `test:harness`) with no public scrub violations.
- **AC-003** (FR-003): pre-write check records that the landed roadmap had no such item; post-landing index refresh proves a FlowIntel roadmap query returns it at indexed SHA equal to `origin/develop`.

## Out of scope

- Implementing the threshold or verdict in `src/core/graph/queries/semantic.ts`.
- Changing FlowIntel, the capability registry, index configuration, version, changelog, publishing or release.

## Testing

- Layer: documentation tier from `harness/config/validation.json`.
- Proof: `npm run gate` runs the documentation tier (doc lints + harness Jest).
- Pre-write check: landed `ROADMAP.md` at `origin/develop` `0ba4f492dbc1e59dcdafd16375b7c657dde6af91` included the documentation-debt track and had no semantic search item; `src/core/graph/queries/semantic.ts` at `b6f209e7` and current `origin/develop` still sorts dot products, slices `k`, and returns the RRF score with no threshold or not-found verdict.
- Post-landing: refresh the FlowIntel index and query the roadmap to prove the item is returned at indexed SHA equal to `origin/develop`.

## Files

| File | Role |
| --- | --- |
| `ROADMAP.md` | Add the Later semantic search not-found verdict item |
| `specs/271-roadmap-semantic-verdict/*.md` | Spec, plan, tasks and checklist for this change |
| `harness/state/handoffs/2026-12-30-roadmap-semantic-verdict.md` | Session handoff |
