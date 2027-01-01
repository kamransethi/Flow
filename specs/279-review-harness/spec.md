# Feature Specification: review-harness

**Spec**: `279-review-harness`
**Mockup**: `(manual)`
**Created**: 2027-01-01
**Status**: Implemented (2027-01-01)
**Workflow**: spec-kit
**Surfaces**: none (internal, harness review enforcement and agent configuration; no product UI)
**Default state**: On by default — no feature flag. Every gate run checks `lint:review`; `flow-reviewer` and `flow-spec-reviewer` are available as subagents.
**Visual evidence**: none (no UI, harness-only change)
**Distinct from**: the prose-only `flow-review` workflow by making the review artifact a deterministic gate input, pinning named reviewer agents to OpenRouter GLM Flash Latest, and checking model availability before work starts.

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

- **Goal**: make review enforcement deterministic so a failed, skipped or stale reviewer cannot pass the gate, pin the reviewer agents to `openrouter/~z-ai/glm-flash-latest`, and fail fast when that model is unavailable.
- **Scope**: named reviewer subagents (`flow-reviewer`, `flow-spec-reviewer`), a gate-enforced `lint:review` check over `review.md` metadata and diff coverage, a model-availability preflight used by `session:start` and `wave:next`, advisory spec review via `spec-review.md`, and updated skills, docs and harness tests.
- **Assumptions / exclusions**: `flow-wave` keeps its name and model pin; `opencode.json` is unchanged; spec review is advisory and not gate-blocking; the gate check verifies artifact presence and diff coverage, not reviewer independence; no automatic model fallback; no product UI change.
- **Confirmed paraphrase**: owner approved the plan on 2027-01-01: full robustness harness, advisory spec review, reviewer agents named `flow-reviewer` and `flow-spec-reviewer`, `flow-wave` kept, reviewer agents pinned to `openrouter/~z-ai/glm-flash-latest`, and only the reviewer agents moved to OpenRouter.

## Approaches considered

- **Option 1**: pin the reviewer model and keep the prose-only skill. Rejected: a failed subagent dispatch still leaves no artifact and no check fails.
- **Option 2**: require any `review.md` in the gate. Rejected: a stale or empty artifact passes and does not prove the current diff was reviewed.
- **Chosen**: named read-only reviewer agents pinned to OpenRouter GLM Flash Latest, a `lint:review` gate level that requires a metadata block covering the branch diff, a model-availability preflight, and an advisory spec-review agent.

## Problem

`flow-review` is a skill instruction, not an executable step. When the reviewer subagent fails (for example because the parent's `opencode-go` quota is exhausted), nothing in the harness notices: `gate` only runs validation levels, `feature:finish` only checks the gate stamp and spec association, and `lint:specs` does not require `review.md`. The reviewer also inherited the parent session's model because no named agent pinned one.

## User scenarios

- As the owner, I want a failed or skipped reviewer to fail the gate so I never merge a risky change without a recorded review.
- As the owner, I want reviewer agents pinned to a known OpenRouter model so changing the model later is a one-line edit.
- As the owner, I want `session:start` and `wave:next` to warn or stop when the reviewer model is unavailable instead of discovering it after hours of work.
- As the owner, I want a cheap advisory spec review before implementation without blocking the gate.

## Requirements

- **FR-001**: Provide `.opencode/agents/flow-reviewer.md` and `.opencode/agents/flow-spec-reviewer.md` as `mode: subagent` agents pinned to `model: openrouter/~z-ai/glm-flash-latest`, with read-only permissions except writing their own review artifact (`specs/**/review.md` or `specs/**/spec-review.md` <!-- lint-docs-ignore -->) and bounded steps; keep `.opencode/agents/flow-wave.md`.
- **FR-002**: Add `npm run lint:review` (`harness/checks/lint-review.js` + `harness/lib/reviewPolicy.js`) and make it a gate level in `harness/config/validation.json` (`always` and `documentation.levels`), not in `lint:all`. When changed files touch a mandatory trigger path (`src/shared/`, `harness/`, `.opencode/agents/`, `src/editor/webviewShell.ts`, `src/core/graph/uvRuntime.ts`, `src/core/graph/diagramCli.ts`), require a `specs/*/review.md` metadata block with `Base`, `Head`, `Reviewer`, `Model` and `Verdict` covering the branch diff. Fail when the artifact is missing, `Base` does not match the merge-base, code changed after `Head`, or `Verdict` is not `pass` (or `needs-changes` with an `Owner disposition` line).
- **FR-003**: Add `npm run check:review-model` (`harness/lib/reviewerModel.js` + `harness/bin/check-review-model.js`) that reads the pinned reviewer models from the agent frontmatter and checks they appear in `opencode models`; `session:start` prints the status or a warning, and `wave:next` fails fast when a reviewer model is unavailable.
- **FR-004**: Update `.agents/skills/flow-review/SKILL.md`, `.agents/skills/flow-build/SKILL.md`, `.opencode/agents/flow-wave.md`, `AGENTS.md`, `harness/HARNESS.md`, `harness/docs/WORKFLOW.md` and `harness/README.md` to dispatch `flow-reviewer`, require the `review.md` metadata block, mention `lint:review` and `check:review-model`, and record that a failed dispatch is a blocker.
- **FR-005**: Provide advisory spec review: `flow-spec-reviewer` writes `specs/<NNN>-<name>/spec-review.md` <!-- lint-docs-ignore --> with `Spec`, `Verdict`, `Reviewer`, `Model` and findings; `flow-build` runs it for non-trivial specs before implementation; it is not gate-blocking.
- **FR-006**: Add or update Jest tests for `lint-review`, `reviewerModel`, `sessionStart`, `validation`, `factorySkills` and `harnessHygiene`, including negative cases for missing/stale/wrong-base review artifacts and unavailable models.

## Clarifications

- The reviewer agent writes `review.md` directly so the artifact records its own session and model; the parent still dispositions findings and fixes code.
- `lint:review` is a gate level rather than part of `lint:all` so the pre-commit hook does not block the first commit before the review runs.
- `Verdict: needs-changes` is allowed only with an `Owner disposition` line; otherwise the agent fixes and re-reviews until `pass`.

## Acceptance criteria

- **AC-001** (FR-001): `.opencode/agents/flow-reviewer.md` and `.opencode/agents/flow-spec-reviewer.md` exist with `mode: subagent`, `model: openrouter/~z-ai/glm-flash-latest`, read-only permissions with artifact edit exceptions, and `flow-wave.md` still exists; a harness test asserts this.
- **AC-002** (FR-002): `harness/tests/lintReview.test.ts` proves `lint:review` passes with no trigger paths, fails on a trigger path without a review artifact, passes with a valid metadata block, and fails on stale `Head`, wrong `Base`, and `needs-changes` without `Owner disposition`.
- **AC-003** (FR-002): `harness/config/validation.json` lists `lint:review` in `always` and `documentation.levels`, and `validation.test.ts` asserts it; `lint:review` is not in `lint:all`.
- **AC-004** (FR-003): `harness/tests/reviewerModel.test.ts` proves available and missing models are detected; `session:start` includes the reviewer-model status/warning; `wave:next` refuses to start when a reviewer model is unavailable.
- **AC-005** (FR-004): `factorySkills.test.ts` asserts the named reviewer agents, metadata block, `lint:review`, `check:review-model` and failed-dispatch blocker in the skills and docs; `harnessHygiene.test.ts` asserts the Windows shell rules for both reviewer agents.
- **AC-006** (FR-005): `flow-spec-reviewer` agent exists and `flow-build` names the advisory `spec-review.md` step; no gate check requires `spec-review.md`.
- **AC-007** (FR-006): `npm run test:harness` passes; `npm run lint:docs`, `npm run lint:specs` and `npm run check:review-model` pass.
- **AC-008** (FR-002, FR-004): the change itself goes through `flow-reviewer` and records a valid `specs/279-review-harness/review.md` <!-- lint-docs-ignore -->; `npm run gate` is green on the committed HEAD.

## Out of scope

- Automatic model fallback or provider failover; a missing model fails fast and is reported.
- Changing `opencode.json` or `.opencode/agents/flow-wave.md` model pins.
- Gate-blocking spec review or semantic grading of review findings.
- Product UI changes, telemetry or webview i18n.

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?` — harness Jest tests plus the gate.
- Proof: `npm run test:harness`, `npm run lint:docs`, `npm run lint:specs`, `npm run check:review-model`, `npm run gate`.
- AC-001/AC-005: `harness/tests/factorySkills.test.ts`, `harness/tests/harnessHygiene.test.ts`.
- AC-002: `harness/tests/lintReview.test.ts`.
- AC-003: `harness/tests/validation.test.ts`.
- AC-004: `harness/tests/reviewerModel.test.ts`, `harness/tests/sessionStart.test.ts`, `harness/tests/waveRunner.test.ts`.
- AC-006: `harness/tests/factorySkills.test.ts`.
- AC-007/AC-008: commands above plus `specs/279-review-harness/review.md` <!-- lint-docs-ignore -->.

## Files

| File | Role |
| --- | --- |
| `.opencode/agents/flow-reviewer.md`, `.opencode/agents/flow-spec-reviewer.md` | Pinned reviewer subagents |
| `harness/lib/reviewPolicy.js`, `harness/checks/lint-review.js` | Review artifact policy and gate check |
| `harness/lib/reviewerModel.js`, `harness/bin/check-review-model.js` | Reviewer model preflight |
| `harness/config/validation.json`, `package.json` | Gate levels and npm scripts |
| `harness/lib/sessionState.js`, `harness/bin/session-start.js`, `harness/lib/waveRunner.js` | Preflight status/warning and wave fail-fast |
| `.agents/skills/flow-review/SKILL.md`, `.agents/skills/flow-build/SKILL.md`, `.opencode/agents/flow-wave.md` | Agent routing and artifact contract |
| `AGENTS.md`, `harness/HARNESS.md`, `harness/docs/WORKFLOW.md`, `harness/README.md` | Harness documentation |
| `harness/tests/*` | Focused harness tests |
| `specs/279-review-harness/*` | Spec, plan, tasks, checklist, review artifact |
