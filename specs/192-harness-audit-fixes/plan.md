# Implementation Plan: Harness audit fixes and owner guide

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-21

## Approach

- Start from `develop` in a feature worktree. Renumber the later bpmn spec
  first so `spec:new` allocates 192 without colliding with the active d2 spec
  190.
- Add failing harness fixtures before each fix, then make the smallest code
  change.
- Move the cost-row commit in `finishFeature` after the base merge; keep the
  existing on-branch path only for the no-base-checkout case.
- Extend the existing `lint-specs` and `lint-docs` checks rather than adding
  scripts.
- Update the owner guide and the mechanics docs in the same change.

## Architecture and contracts

- No webview/host message changes; no persisted product state.
- Git/worktree lifecycle contract: cost ledger and branch-note removal now
  happen on `develop` after merge so the branch diff never edits `COSTS.md`.
- Guardrail contract: `lint:specs` gains a spec-number uniqueness rule and
  reads fence-stripped text for Understanding; `lint:docs` scans
  `harness/HARNESS.md`.

## Files and layers

- Harness logic: `harness/lib/finishFeature.js`, `harness/lib/sessionState.js`.
- Harness checks: `harness/checks/lint-specs.js`, `harness/checks/lint-docs.js`.
- Harness tests: `harness/tests/finishFeature.test.ts`,
  `harness/tests/lintSpecs.test.ts`, `harness/tests/lintDocs.test.ts`.
- Docs: `harness/HARNESS.md`, `harness/README.md`, `harness/docs/WORKFLOW.md`,
  `docs/adr/0019-harness-lifecycle-and-acceptance.md`.
- Renumber: the old 189 `bpmn-context-menu` folder to
  `specs/191-bpmn-context-menu`, and `specs/191-bpmn-context-menu/acceptance/bpmn-context-menu.md`,
  its `.frames.json` and `.evidence.json`.

## Risks and out of scope

- Two finishes running at the exact same moment still contend for the shared
  `develop` checkout; this change only removes the ledger merge conflict.
- Existing active worktrees are not touched; the d2 worktree keeps number 190.
- Application code, UI, tokens and product behavior are out of scope.
