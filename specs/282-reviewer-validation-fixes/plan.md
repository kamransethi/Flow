# Implementation Plan: reviewer-validation-fixes

**Spec**: [spec.md](spec.md)
**Created**: 2027-01-02

## Approach

- Smallest complete fix in existing harness/agent surfaces: broaden reviewer edit globs to worktree-relative artifact paths; extend the review skill and agent prompt with existing-test conflict checks and host-agnostic shell guidance; make advisory spec review required in `flow-build`, scaffolded in `harness/lib/specs.js` and visible as a non-failing notice in `lint-specs.js`; add worktree session-Location guidance to `flow-build`, `WORKFLOW.md` and `feature:start` output.
- Reuse the existing `permissions` action/resource model, existing `lintSpecs` return shape (add `advisories`), existing `checklistScaffold` and existing Jest harness fixtures.

## Architecture and contracts

- No product runtime, messages, payloads or persistence change; harness-only authority and guidance.
- Reviewer agents keep deny-all + read/glob/grep + read-only git shell allow rules; edit allow resources become `specs/*/review.md` and `.opencode/worktrees/*/specs/*/review.md` (same for `spec-review.md`).
- `lintSpecs` returns `{ checked, problems, advisories }`; advisories print with an `advisory:` prefix and never change the exit code.
- Spec review remains advisory: only `flow-reviewer` has a gate check (`lint:review`); `spec-review.md` is informational.

## Files and layers

- Agents and skills: `.opencode/agents/flow-reviewer.md`, `.opencode/agents/flow-spec-reviewer.md`, `.opencode/agents/flow-wave.md`, `.agents/skills/flow-review/SKILL.md`, `.agents/skills/flow-build/SKILL.md`.
- Docs: `harness/docs/WORKFLOW.md`, `harness/HARNESS.md`.
- Harness: `harness/lib/specs.js`, `harness/checks/lint-specs.js`, `harness/bin/start-feature.js`.
- Tests (Jest, node environment): `harness/tests/factorySkills.test.ts`, `harness/tests/harnessHygiene.test.ts`, `harness/tests/lintSpecs.test.ts`, `harness/tests/specNew.test.ts`, `harness/tests/startFeature.test.ts`.
- State: `harness/state/handoffs/2027-01-02-reviewer-validation-fixes.md`, `harness/state/feedback/2027-01-02-reviewer-validation-fixes.md`.

## Risks and out of scope

- Wildcard resource matching is whole-path with `*` crossing `/`; tests assert the literal patterns so a future path change fails loudly. Over-broad edit paths are avoided by keeping artifacts under the owning spec folder.
- Spec-review advisories are intentionally non-blocking; a skipped spec review still finishes the gate, but is visible in `lint:specs` output and the checklist. Gate-blocking spec review and the `intel-ctrl-harness` recommendation are out of scope.
- Cost rows for historical runs stay unchanged; future runs count when the session Location is the worktree.
