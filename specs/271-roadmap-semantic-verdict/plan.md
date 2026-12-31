# Implementation Plan: roadmap-semantic-verdict

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-30

## Approach

- Re-read the landed `ROADMAP.md` including the documentation-debt track, verify the finding in `src/core/graph/queries/semantic.ts`, then add one Later bullet citing spec 165 and the source path.

## Architecture and contracts

- None; Markdown only.

## Files and layers

- `ROADMAP.md`: one Later item for the semantic search not-found verdict.
- `specs/271-roadmap-semantic-verdict/*.md`: tracked record for the documentation-tier gate.
- `harness/state/handoffs/2026-12-30-roadmap-semantic-verdict.md`: session handoff.
- Test layer: documentation tier (`lint:docs`, `lint:specs`, `lint:acceptance`, `lint:evals`, `lint:adr-catalog`, `test:harness`).

## Risks and out of scope

- Risk: wording implies the fix is queued. Mitigation: keep it under Later and state the owner chose to note it only.
- Out of scope: code changes, FlowIntel index config, release or publish.
