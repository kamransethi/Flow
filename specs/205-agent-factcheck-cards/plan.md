# Implementation Plan: agent-factcheck-cards

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-22

## Approach

- Add the rule where agents always see it (`AGENTS.md` STOP items 2 and 6) and its procedure in the default interactive skill (`flow-build` §1 and §3), then guard the wording in the existing `harness/tests/factorySkills.test.ts` contract suite.

## Architecture and contracts

- Layers: agent guidance and harness static contract test; no runtime, message, storage or API change.

## Files and layers

- `harness/tests/factorySkills.test.ts` — Jest Layer 1 wording assertions (test first).
- `AGENTS.md` — standing orders only.
- `.agents/skills/flow-build/SKILL.md` — fact-check and paraphrase/question-card procedure.

## Risks and out of scope

- Static tests check wording, not conversation behaviour; real compliance still relies on the agent following the instructions. Unattended `flow-wave` and the "just do it" waiver stay unchanged.
