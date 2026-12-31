# Implementation Plan: roadmap

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-30

## Approach

- Draft `ROADMAP.md` from FlowIntel queries cross-checked against `CHANGELOG.md`, `harness/HARNESS.md`, `harness/docs/WORKFLOW.md`, recent specs and ADRs; link every item.

## Architecture and contracts

- None; Markdown only.

## Files and layers

- `ROADMAP.md`: public roadmap.
- `specs/269-roadmap/*.md`: tracked record for the documentation-tier gate.
- Test layer: documentation tier (`lint:docs`, `lint:specs`, `lint:acceptance`, `lint:evals`, `lint:adr-catalog`, `test:harness`).

## Risks and out of scope

- Risk: stale roadmap items. Mitigation: maintenance section and linked evidence.
- Out of scope: product, release, publish and private index config.
