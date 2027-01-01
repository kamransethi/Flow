# Implementation Plan: review-harness

**Spec**: [spec.md](spec.md)
**Created**: 2027-01-01

## Approach

- Make the review artifact a deterministic gate input: a new `lint:review` check reads changed files against the branch base and requires a `review.md` metadata block covering the diff when mandatory trigger paths change.
- Pin two named reviewer subagents to `openrouter/~z-ai/glm-flash-latest` so the model is one frontmatter line and the reviewer no longer inherits the parent's model.
- Add a small model-availability preflight that reads the pinned models from the agent files and checks `opencode models`; surface it in `session:start` and fail fast in `wave:next`.
- Keep spec review advisory: `flow-spec-reviewer` writes `spec-review.md`; `flow-build` runs it for non-trivial specs; no gate check requires it.
- Reuse existing harness patterns: `harness/lib/validation.js` gate levels, `harness/lib/sessionState.js` context lines, `harness/lib/waveRunner.js` preflight, `harness/tests/*` temp-fixture tests.

## Architecture and contracts

- `harness/lib/reviewPolicy.js`: pure helpers for mandatory trigger matching, review metadata block parsing, and coverage validation against git base/head. `harness/checks/lint-review.js` is the CLI wrapper.
- `review.md` metadata block: bullet lines `- **Base**: <sha>`, `- **Head**: <sha>`, `- **Reviewer**: <id>`, `- **Model**: <provider/model>`, `- **Verdict**: pass|needs-changes`; optional `- **Owner disposition**: <text>`. Multiple blocks are allowed (wave phases append sections); any block covering the diff satisfies the check.
- Coverage: `Base` must match the merge-base of the base ref and HEAD; `Head` must be an ancestor of HEAD; changes after `Head` may only touch `specs/` and `harness/state/`.
- `lint:review` runs as a gate level (`validation.json` `always` and `documentation.levels`), not in `lint:all`, so pre-commit does not block the first commit before review.
- `harness/lib/reviewerModel.js` reads `model:` from `.opencode/agents/flow-reviewer.md` and `flow-spec-reviewer.md`, runs `opencode models` (injectable runner for tests), and reports available/missing. `check:review-model` exits non-zero on missing; `session:start` prints status/warning; `wave:next` throws before launching a wave.
- Agent permissions: deny all by default, allow read/glob/grep, allow edit only `specs/**/review.md` and `specs/**/spec-review.md` <!-- lint-docs-ignore -->, allow read-only git shell commands (`git diff*`, `git log*`, `git show*`, `git status*`, `git rev-parse*`, `git merge-base*`). `steps: 40`.

## Files and layers

- Agents: `.opencode/agents/flow-reviewer.md`, `.opencode/agents/flow-spec-reviewer.md`.
- Gate check: `harness/lib/reviewPolicy.js`, `harness/checks/lint-review.js`, `harness/config/validation.json`, `package.json`.
- Preflight: `harness/lib/reviewerModel.js`, `harness/bin/check-review-model.js`, `harness/lib/sessionState.js`, `harness/bin/session-start.js`, `harness/lib/waveRunner.js`.
- Skills/docs: `.agents/skills/flow-review/SKILL.md`, `.agents/skills/flow-build/SKILL.md`, `.opencode/agents/flow-wave.md`, `AGENTS.md`, `harness/HARNESS.md`, `harness/docs/WORKFLOW.md`, `harness/README.md`.
- Tests: `harness/tests/lintReview.test.ts`, `harness/tests/reviewerModel.test.ts`, `harness/tests/sessionStart.test.ts`, `harness/tests/validation.test.ts`, `harness/tests/factorySkills.test.ts`, `harness/tests/harnessHygiene.test.ts`, `harness/tests/waveRunner.test.ts`.

## Risks and out of scope

- The check proves artifact presence and diff coverage, not reviewer independence; `review.md` remains evidence, not cryptographic proof.
- GLM Flash Latest may miss subtle findings; changing the model is one frontmatter line in each reviewer agent.
- No automatic model fallback; unavailable OpenRouter/GLM fails fast at preflight and the gate still requires the artifact.
- `opencode.json` and `flow-wave.md` model pins stay unchanged; spec review is advisory; no product UI changes.
