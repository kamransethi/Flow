# Implementation Plan: roadmap-documentation-debt

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-30

## Approach

- Re-verify the four items with FlowIntel MCP queries and repository source, then add one linked section to `ROADMAP.md`.

## Architecture and contracts

- None; Markdown only.

## Files and layers

- `ROADMAP.md`: public documentation-debt / explain-itself track.
- `specs/270-roadmap-documentation-debt/*.md`: tracked record for the documentation-tier gate.
- Test layer: documentation tier (`lint:docs`, `lint:specs`, `lint:acceptance`, `lint:evals`, `lint:adr-catalog`, `test:harness`).

## Risks and out of scope

- Risk: stale roadmap items. Mitigation: linked evidence and the existing roadmap maintenance section.
- Out of scope: product, release, publish, new font/theme docs, capability-registry edits and private index config.
