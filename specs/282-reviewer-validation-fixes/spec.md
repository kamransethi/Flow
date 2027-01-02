# Feature Specification: reviewer-validation-fixes

**Spec**: `282-reviewer-validation-fixes`
**Mockup**: `(manual)`
**Created**: 2027-01-02
**Status**: Implemented (2027-01-02)
**Workflow**: spec-kit
**Surfaces**: none (internal, harness reviewer agents, skills and validation guidance; no product UI)
**Default state**: On by default — no feature flag. Reviewer permissions, review guidance and the advisory spec-review notice apply to every session and validation run.
**Visual evidence**: none (no UI, harness-only change)
**Distinct from**: spec 279 by fixing worktree-relative reviewer artifact permissions and session-Location guidance, adding stale-test/spec checks and host-agnostic shell rules to both reviewers, and making the advisory spec review required in `flow-build`, scaffolded in new specs and visible as a non-failing notice in `lint:specs`.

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

- **Goal**: fix the validation-harness frictions observed during spec 281 so reviewers can write their own artifacts from a feature worktree, mechanical misses such as stale existing tests are caught by review, shell guidance works on every machine, the advisory spec reviewer is reliably invoked without blocking the gate, and the retro gaps are recorded in harness state.
- **Scope**: reviewer agent permissions for worktree-relative artifact paths; stale-test/spec conflict checks in the flow-review contract; host-agnostic shell guidance; required advisory spec-review dispatch in `flow-build`, checklist scaffolding and a non-failing `lint:specs` advisory notice; worktree session-Location guidance for artifact writes and cost accounting; the retro feedback record; matching harness tests and docs.
- **Assumptions / exclusions**: spec review stays advisory per the owner's 2027-01-02 decision; the `intel-ctrl-harness` assessment (FlowIntel/FlowCtrl contract) is a separate follow-up and is not folded in; spec 279/281 finished records are not rewritten; model pins and `opencode.json` are unchanged; no product UI, no FlowCtrl changes and no change to `agent-cost` database queries.
- **Confirmed paraphrase**: the owner approved keeping the spec reviewer advisory but reliably invoked, and keeping this enhancement focused on reviewer validation fixes rather than the `intel-ctrl-harness` recommendation.

## Approaches considered

- **Option 1**: require `spec-review.md` at the gate. Rejected: owner chose advisory spec review; a blocking artifact would also fail specs whose review happens before the permission/reliability fixes land.
- **Option 2**: keep spec review advisory and rely on prose only. Rejected: spec 281 skipped it with nothing visible in any check.
- **Option 3 (chosen)**: keep the verdict advisory, make dispatch a required `flow-build` step, add a spec-review item to the new-spec checklist scaffold, and print a non-failing `lint:specs` advisory notice when a spec-kit spec has no `spec-review.md`.
- **Reviewer write fix**: broaden edit permissions to both the owning spec folder and worktree-relative spec folders (`.opencode/worktrees/*/specs/*/`), and direct the parent session to the worktree Location; relying on Location alone would break sessions started from the main checkout, including FlowCtrl-style launches.
- **Stale-test blind spot**: add an explicit existing-test/spec conflict check to both the flow-review skill and the reviewer agent prompt; the gate remains the backstop for test execution.

## Problem

Spec 281 exposed five gaps in the validation harness: a `flow-reviewer` and `flow-spec-reviewer` running with the main checkout as session Location could not write `review.md` into `.opencode/worktrees/<branch>/specs/...`, forcing the parent to transcribe verdicts; the reviewer missed a stale existing test that the gate later caught; `flow-spec-reviewer` was never dispatched and nothing made the skip visible; both reviewer prompts hard-coded Windows PowerShell 5.1 on a Linux host; and the cost row recorded `0` sessions / `$0.00` because the parent session Location stayed at the repo root instead of the worktree.

## User scenarios

- As the flow maintainer, I want a reviewer launched from the main checkout or the worktree to write its own `review.md`/`spec-review.md` without the parent transcribing it.
- As a reviewer consumer, I want the reviewer to flag existing tests or specs that still assert old behaviour for a changed surface before the gate fails on them.
- As an agent on Windows, macOS or Linux, I want shell guidance that works on my host instead of Windows-only commands.
- As the owner, I want advisory spec review to actually run and its absence to be visible without blocking the gate.
- As a session operator, I want guidance that makes the worktree the session Location so permissions and cost accounting match the feature branch.

## Requirements

- **FR-001**: Both reviewer agents allow editing only their own artifact at `specs/*/review.md` / `specs/*/spec-review.md` and at `.opencode/worktrees/*/specs/*/review.md` / `.opencode/worktrees/*/specs/*/spec-review.md`, keeping deny-all, read-only discovery and read-only git shell rules.
- **FR-002**: The flow-review skill and `flow-reviewer` agent require checking existing tests, fixtures and specs that assert old behaviour for every changed surface and reporting required updates or confirming none exist.
- **FR-003**: Host-shell guidance in the flow-review skill, both reviewer agents, `flow-wave` and `WORKFLOW.md` covers both Windows PowerShell 5.1 and POSIX shells (prefer read/grep tools, avoid `sed`/`head`/`wc`, PowerShell has no `&&` so chain with `;`, `rg -g '<glob>'`, empty `rg` exits 1) instead of claiming a Windows-only host.
- **FR-004**: Advisory spec review is reliably invoked: `flow-build` requires dispatching `flow-spec-reviewer` before implementation for every spec-kit spec while keeping its verdict advisory; the new-spec checklist scaffold includes a spec-review item; `lint:specs` prints a non-failing advisory notice for non-Draft spec-kit specs created after `NEW_RULES_CUTOFF` that lack `spec-review.md`.
- **FR-005**: The retro gaps from spec 281 and the worktree session-Location cause are recorded: spec 282 records the problem, `feature:start` output, `flow-build`, `WORKFLOW.md` and `harness/HARNESS.md` say to make the worktree the session Location (a shell `cd` alone does not move it) for worktree-relative permissions and cost tracking, and this run's feedback fragment records the 281 frictions and fixes.
- **FR-006**: Harness tests prove the permissions, stale-test guidance, portable shell rules, spec-review dispatch/scaffold/advisory notice and worktree Location guidance; both reviewers write their artifacts themselves on this branch; `npm run lint:all`, `npm run check:review-model`, the mandatory `flow-reviewer` pass and `npm run gate` are green on the final HEAD.

## Clarifications

- Owner decision 2027-01-02: spec review stays advisory and must be reliably invoked; the `intel-ctrl-harness` recommendation stays a separate follow-up.

## Acceptance criteria

- **AC-001** (FR-001): `harness/tests/factorySkills.test.ts` asserts both reviewer agents keep deny-all/read-only rules and allow edit for `specs/*/review.md` and `.opencode/worktrees/*/specs/*/review.md` (or `spec-review.md`); artifact metadata records the reviewer agents, and the worktree-Location live dispatch writes `spec-review.md` and `review.md` directly (authorship is process evidence, not a Jest assertion).
- **AC-002** (FR-002): `harness/tests/factorySkills.test.ts` asserts the flow-review skill and reviewer agent require checking existing tests/fixtures/specs for old-behaviour assertions.
- **AC-003** (FR-003): `harness/tests/harnessHygiene.test.ts` keeps the PowerShell-positive assertions (Windows PowerShell 5.1, `sed`, `rg -g '<glob>'`) and adds POSIX coverage in `WORKFLOW.md`, `flow-wave`, the flow-review skill and both reviewer agents, without a Windows-only host claim.
- **AC-004** (FR-004): `harness/tests/factorySkills.test.ts` asserts `flow-build` requires advisory spec-review dispatch; `harness/tests/specNew.test.ts` asserts the scaffold checklist includes the spec-review item; `harness/tests/lintSpecs.test.ts` asserts a non-Draft post-cutoff spec-kit spec without `spec-review.md` gets an advisory notice while `problems` stays empty, and that Draft and legacy specs do not.
- **AC-005** (FR-005): `harness/tests/startFeature.test.ts` and `harness/tests/factorySkills.test.ts` assert worktree session-Location guidance; `specs/282-reviewer-validation-fixes` and `harness/state/feedback/2027-01-02-reviewer-validation-fixes.md` record the 281 retro frictions and fixes.
- **AC-006** (FR-006): `npm run test:harness`, `npm run lint:all`, `npm run check:review-model`, the recorded `flow-reviewer` review and `npm run gate` pass on the final HEAD.

## Out of scope

- Gate-blocking spec review or automatic semantic grading of reviewer findings.
- The `intel-ctrl-harness` FlowIntel/FlowCtrl recommendation; it remains a separate assessment and spec.
- Rewriting the finished spec 279/281 records or historical `cost.md` rows.
- Changing reviewer model pins, `opencode.json`, `agent-cost` database queries or product UI.

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?` — harness Jest tests plus the gate.
- Proof: `npm run test:harness`, `npm run lint:all`, `npm run check:review-model`, `npm run lint:review`, `npm run gate`.
- AC-001/AC-002/AC-004/AC-005: `harness/tests/factorySkills.test.ts`, `harness/tests/lintSpecs.test.ts`, `harness/tests/specNew.test.ts`, `harness/tests/startFeature.test.ts`.
- AC-003: `harness/tests/harnessHygiene.test.ts`.
- AC-004: `harness/tests/lintSpecs.test.ts`, `harness/tests/specNew.test.ts`.
- AC-006: commands above plus `specs/282-reviewer-validation-fixes/review.md` and `spec-review.md`.

## Files

| File | Role |
| --- | --- |
| `.opencode/agents/flow-reviewer.md`, `.opencode/agents/flow-spec-reviewer.md` | Worktree artifact permissions, stale-test check, portable shell rules |
| `.agents/skills/flow-review/SKILL.md` | Review contract additions |
| `.agents/skills/flow-build/SKILL.md` | Required advisory spec-review dispatch and worktree Location guidance |
| `.opencode/agents/flow-wave.md` | Portable shell rules |
| `harness/docs/WORKFLOW.md`, `harness/HARNESS.md` | Review, shell and worktree Location documentation |
| `harness/lib/specs.js` | New-spec checklist scaffold spec-review item |
| `harness/checks/lint-specs.js` | Non-failing advisory notice for missing `spec-review.md` |
| `harness/bin/start-feature.js` | Worktree Location reminder in the start output |
| `harness/tests/factorySkills.test.ts`, `harness/tests/harnessHygiene.test.ts`, `harness/tests/lintSpecs.test.ts`, `harness/tests/specNew.test.ts`, `harness/tests/startFeature.test.ts` | Checks for AC-001 to AC-005 |
| `harness/state/handoffs/2027-01-02-reviewer-validation-fixes.md`, `harness/state/feedback/2027-01-02-reviewer-validation-fixes.md` | Session handoff, feedback row and retro record |
| `specs/282-reviewer-validation-fixes/*` | Spec artifacts, spec review, implementation review and cost row |
