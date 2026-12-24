# Review — agent-factcheck-cards

- **Changed files reviewed**: `AGENTS.md`, `.agents/skills/flow-build/SKILL.md`, `harness/tests/factorySkills.test.ts` (follow-up commit also `specs/205-agent-factcheck-cards/spec.md`, `harness/state/HARNESS-FEEDBACK.md`). <!-- lint-docs-ignore -->
- **Base**: `04677e3`
- **First reviewed head**: `7b01dc0`
- **Re-reviewed head**: `5b706df` (diff `04677e3..5b706df`)
- **Reviewer**: one bounded fresh subagent, session `ses_d61522a21ffeqpavWU6XdRYnkn`, read-only, no nested agents.
- **Files inspected by reviewer**: diff, `AGENTS.md`, `.agents/skills/flow-build/SKILL.md`, `harness/tests/factorySkills.test.ts`, `.opencode/agents/flow-wave.md`, spec/plan/tasks.

## Findings (initial review at `7b01dc0`)

- **High — `AGENTS.md:35` (with `.opencode/agents/flow-wave.md` lines 69 and 79; `harness/tests/factorySkills.test.ts:188`)**: The unconditional assumption-question rule also applied to unattended `flow-wave` runs, which read `AGENTS.md`; the existing test only checked that `flow-wave.md` itself omitted the wording.
- **Medium — `AGENTS.md:35` (vs `.agents/skills/flow-build/SKILL.md` lines 14 and 32-33)**: "changes scope, behaviour or approach" was broader than the spec's "changes what gets built" and conflicted with flow-build §2 letting the agent settle architecture choices.
- **Medium — `harness/tests/factorySkills.test.ts:50-68`**: Document-wide keyword checks did not verify fact-checking before planning or the option-description requirement; the §3 slice ran to §5 instead of §4; the claim/premise regex was wording-brittle.

## Resolutions (commit `5b706df`)

- **High**: `AGENTS.md` item 6 now applies card questions to interactive work only and states unattended `flow-wave` runs never ask the owner and stop with a reported blocker; the test asserts the carve-out.
- **Medium (wording)**: `AGENTS.md` and flow-build use "changes what gets built"; §3 includes card-option descriptions.
- **Medium (test)**: `factorySkills.test.ts` slices bounded sections (`AGENTS.md` items 2 and 6, flow-build §1–§2 and §3–§4), uses whitespace-tolerant regexes, checks fact-check-before-planning, option descriptions, recommended option first, and the unattended carve-out.

## Re-review (`5b706df`)

All three findings confirmed resolved; no new blocking findings. Residual risks: static wording tests cannot prove conversational compliance, and "never as prose" assumes a host with the structured question tool.

## Checks run

- `npm test -- harness/tests/factorySkills.test.ts` — 11 passed at `5b706df`.
- `npm run lint:docs` — OK.
- `npm run lint:specs` — OK.
- `npm run gate` — run on the final commit after this artifact.
