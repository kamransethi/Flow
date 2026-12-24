# Feature Specification: agent-factcheck-cards

**Spec**: `205-agent-factcheck-cards`
**Mockup**: `(manual)`
**Created**: 2026-12-22
**Status**: Implemented (2026-12-22)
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

- **Goal**: agents verify the owner's factual claims and premises against the codebase before planning, and confirm every consequential assumption by paraphrasing the request in the structured question-card tool rather than prose.
- **Scope**: the always-on standing order in `AGENTS.md` (STOP items 2 and 6), the detailed procedure in `.agents/skills/flow-build/SKILL.md` (§1 Questions, §3 Paraphrase), and wording contract assertions in `harness/tests/factorySkills.test.ts`.
- **Assumptions / exclusions**: applies to interactive `flow-build`; unattended `flow-wave` stays non-interactive; `flow-debug` and `flow-review` are unchanged; no new lint, tool or eval task; "just do it" still lets the owner waive questions.
- **Confirmed paraphrase**: owner selected "AGENTS.md + flow-build + test" in the structured question card on 2026-12-22.

## Approaches considered

- **Option 1**: change `AGENTS.md` only — always loaded, but it is standing orders and routes only, so the detailed procedure does not belong there.
- **Option 2**: change the `flow-build` skill only — detailed, but it is loaded only when the agent invokes the skill, so a skipped skill skips the rule.
- **Option 3**: add a lint for fact-checking or card questions — cannot judge prose or conversation behaviour.
- **Chosen**: a short always-on standing order in `AGENTS.md`, the procedure in `flow-build`, and wording assertions in the existing `factorySkills` contract test.

## Problem

Agents took vague owner requests at face value, sometimes building on premises the code contradicts, and buried assumptions in prose instead of confirming them through the structured question-card UI. The existing STOP item 6 mentioned card questions only for "a lot of assumptions" and did not require fact-checking the ask or paraphrasing assumptions as card options.

## User scenarios

- As the owner, when my request contains a wrong premise about what the code does, the agent verifies it against the repo and tells me what is actually true before proposing or making changes.
- As the owner, when the agent has to assume scope, behaviour or approach, it paraphrases my request and asks me to choose via the card question tool with concrete options and a recommended one first, not as a prose question.

## Requirements

- **FR-001**: `AGENTS.md` requires fact-checking every factual claim and premise in the owner's request against the code (`codegraph explore`, `rg` or reading source) before planning or building, and reporting mismatches before acting.
- **FR-002**: `AGENTS.md` requires interactive work to paraphrase the request and ask any assumption that changes what gets built through the structured question-card tool with concrete options and a recommended one first, never as prose; unattended `flow-wave` runs never ask and stop with a reported blocker instead.
- **FR-003**: `.agents/skills/flow-build/SKILL.md` §1 and §3 state the fact-check step and the paraphrase-in-card-question procedure for assumptions.
- **FR-004**: `harness/tests/factorySkills.test.ts` asserts the fact-check and card-question rules in bounded `AGENTS.md` and `flow-build` sections, keeps the unattended `flow-wave` carve-out, and keeps `flow-wave` itself non-interactive.

## Clarifications

- Owner chose "AGENTS.md + flow-build + test" over skill-only or docs-only options in the card question (2026-12-22).

## Acceptance criteria

- **AC-001** (FR-001): `harness/tests/factorySkills.test.ts` asserts `AGENTS.md` and `flow-build` require fact-checking the owner's claims against the codebase before planning.
- **AC-002** (FR-002): the same test asserts `AGENTS.md` and `flow-build` require consequential assumptions to be paraphrased and asked through the structured question tool with descriptions and a recommended option first, not prose, and that `AGENTS.md` scopes this to interactive work and tells unattended `flow-wave` runs to report a blocker instead.
- **AC-003** (FR-003): `flow-build` §1 and §3 contain the procedure, and the existing `flow-wave` non-interactive assertion still passes.
- **AC-004** (FR-004): `npm test -- harness/tests/factorySkills.test.ts` passes and `npm run lint:docs` accepts the edited guidance.

## Out of scope

- Changing `.opencode/agents/flow-wave.md`, `flow-debug` or `flow-review`.
- New mechanical lints for conversation behaviour, a new eval task, or a question-tool UI change.
- Removing the "just do it" waiver or adding questions to unattended waves.

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?` — static instruction contract, Layer 1 Jest.
- Proof: `npm test -- harness/tests/factorySkills.test.ts` covers AC-001–AC-004; `npm run lint:docs` covers path/section pointers; `npm run gate` covers the change.
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `AGENTS.md` | standing orders for fact-checking and structured card questions |
| `.agents/skills/flow-build/SKILL.md` | detailed interactive procedure |
| `harness/tests/factorySkills.test.ts` | static contract assertions |
