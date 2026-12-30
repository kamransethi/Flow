# Implementation Plan: docs-harness-factory

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-30

## Approach

Update Markdown only. Bring the writing and diagrams pages and README up to the landed Page view, alert, OFK and surface behavior; fix public counts; add a concise hand-written Page breaks section to `skills/flow-markdown/SKILL.md` and regenerate its `.opencode` copy with `npm run generate:skills`; add `## The software factory` to `harness/HARNESS.md` with a pointer-only sentence in `AGENTS.md`. Record the lane in spec 265 with feedback and handoff fragments.

## Architecture and contracts

No code, schema, message types, settings or persistence change. The bundled skill keeps generated blocks untouched; the new section sits outside them and still passes the generator parity and lightweight checks.

## Files and layers

- Docs site and README: `docs/site/02.writing/01.writing.md`, `docs/site/03.diagrams/01.diagrams.md`, `docs/site/08.guides/01.obsidian-alternative-vs-code.md`, `README.md`; verified by `lint:docs` and `docs:build`.
- Agent skill: `skills/flow-markdown/SKILL.md` and generated `.opencode/skills/flow-markdown/SKILL.md`; verified by `generate:skills --check` and focused skill Jest.
- Harness guide/router: `harness/HARNESS.md` and `AGENTS.md`; verified by `lint:docs` and harness Jest.
- Lane artifacts: `specs/265-docs-harness-factory/`, `harness/state/feedback/`, `harness/state/handoffs/`; verified by `lint:specs` and the documentation-tier gate.

## Risks and out of scope

Docs only; no merge, publish, version bump or credential/env read. Residual risk is stale prose if another lane changes behavior before this branch finishes; re-check against fresh `origin/develop` at finish.
