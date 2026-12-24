# Feature Specification: Harness audit fixes and owner guide

**Spec**: `192-harness-audit-fixes`
**Mockup**: `(manual)`
**Created**: 2026-12-21
**Status**: Implemented (2026-12-21)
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

The owner found that the harness still had a few gaps after spec 189 and the
parallel bpmn merge: a stale `handoff` skill reference, a `COSTS.md` merge
conflict when two features finished, duplicate spec number 189, the new
`harness/HARNESS.md` not being lint-checked, and fenced code able to satisfy
the Understanding check. The owner wants every one of those fixed, the
changes committed through the normal worktree workflow, and `HARNESS.md`
updated to describe the fixed behaviour.

- **Goal**: fix the six concrete harness issues found in the audit, keep the
  guardrails green, and keep the owner guide accurate.
- **Scope**: `harness/lib/finishFeature.js`, `harness/checks/lint-specs.js`,
  `harness/checks/lint-docs.js`, `harness/lib/sessionState.js`, harness tests,
  harness docs, `harness/HARNESS.md`, and the numbered spec/acceptance paths
  for the bpmn-context-menu feature.
- **Assumptions / exclusions**: no application code under `src/` changes; no
  new dependency; the duplicate number is resolved by renumbering the later
  bpmn spec to the next free unique number (191, leaving 190 for the active
  d2 worktree); the existing active worktrees are not touched.
- **Confirmed paraphrase**: fix the found harness defects with tests, commit
  them from a feature worktree through the gate and finish flow, and update
  the owner-facing `HARNESS.md` so it no longer lists those defects as known
  limits.

## Approaches considered

- **Cost ledger**: (1) append the cost row after merging on `develop` (chosen),
  (2) auto-resolve a `COSTS.md` merge conflict in `finishFeature`, or (3) put
  a lock around finishes. Option 1 is the smallest complete fix: the append
  happens once, on the base tree, so two branches never both edit the ledger.
- **Spec number collision**: (1) renumber the later `189-bpmn-context-menu`
  folder to 191 (chosen), (2) renumber `189-superpowers-factory`, or (3) only
  add a lint. Renumbering the later feature touches far fewer references and
  keeps the already-recorded spec 189 references in ADR/state history.
- **New doc linting**: include `harness/HARNESS.md` in the existing
  `lint:docs` guidance filter instead of creating a separate check.
- **Understanding fences**: evaluate Understanding against the already
  computed fence-stripped spec text in `lint-specs.js`, rather than adding a
  new parser.
- **Stale handoff wording**: replace it with the actual state/branch-note
  instructions rather than creating a new skill.

## Problem

After spec 189 and the bpmn-context-menu merge:

1. `harness/README.md` and `harness/lib/sessionState.js` mention a `handoff`
   skill that does not exist.
2. `finishFeature` commits the cost row on the feature branch before merging,
   so any feature that finishes after another feature added a row conflicts on
   `COSTS.md` (observed in merge `6c4e6cf`).
3. Two folders use spec number `189-`, and `lint:specs` does not check number
   uniqueness.
4. `harness/HARNESS.md` is not included in the `lint:docs` guidance scan.
5. The Understanding check parses raw spec text, so a `## Understanding`
   heading inside a fenced code block can satisfy it.

## User scenarios

- As the owner, when two separate features finish, `feature:finish` appends
  both cost rows without a `COSTS.md` merge conflict.
- As the owner, `lint:specs` fails clearly when two spec folders share a
  number, and a fenced example cannot satisfy the Understanding rule.
- As the owner, the harness docs point at real state-update instructions and
  `HARNESS.md` is checked by `lint:docs`.
- As the owner, the spec tree has unique numbered folders and the bpmn
  acceptance record still resolves after renumbering.

## Requirements

- **FR-001**: `finishFeature` shall merge the feature branch into the base
  before appending the cost row and deleting branch notes, committing them on
  the base checkout (or on the branch only when no base checkout exists).
- **FR-002**: `lint:specs` shall reject duplicate three-digit spec numbers and
  ignore fenced code blocks when evaluating `## Understanding`.
- **FR-003**: `lint:docs` shall scan `harness/HARNESS.md`, and stale references
  to a nonexistent `handoff` skill shall be replaced with the actual state or
  branch-note update instruction.
- **FR-004**: The duplicate spec number shall be removed by renumbering
  the old 189 `bpmn-context-menu` folder to `specs/191-bpmn-context-menu` and updating
  its acceptance manifest, checklist and evidence paths.
- **FR-005**: `harness/HARNESS.md` shall exist, be linked from
  `harness/README.md`, and describe the fixed finish ordering, unique spec
  numbers, updated guardrails and health checks.

## Clarifications

- The active `d2-install-retry` worktree uses spec number 190, so the renumber
  chooses 191 to avoid a new collision when it merges.
- The cost row remains recorded even when the post-merge tests on `develop`
  fail, matching the previous behaviour where the branch cost commit was
  already part of the merge.

## Acceptance criteria

- **AC-001** (FR-001): `harness/tests/finishFeature.test.ts` has a regression
  case where `develop` gained another cost row before finish; finish merges
  cleanly, keeps both rows, records its row and removes the worktree.
- **AC-002** (FR-002): `harness/tests/lintSpecs.test.ts` proves duplicate spec
  numbers fail and a fenced `## Understanding` heading does not satisfy the
  rule; live `npm run lint:specs` passes.
- **AC-003** (FR-003): `harness/tests/lintDocs.test.ts` proves
  `harness/HARNESS.md` is scanned; no `handoff` skill reference remains in
  `harness/README.md` or `harness/lib/sessionState.js`; `npm run lint:docs`
  passes.
- **AC-004** (FR-004): only `specs/189-superpowers-factory` uses number 189,
  `specs/191-bpmn-context-menu` holds the mockup/spec, and
  `npm run lint:acceptance` and `npm run lint:specs` pass.
- **AC-005** (FR-005): `harness/HARNESS.md` is tracked, linked from
  `harness/README.md`, documents the corrected behavior, and `npm run
  lint:docs` passes with it scanned.

## Out of scope

- Changing application code, UI, tokens or product docs.
- Touching the active `d2-install-retry` or `wikilinks-core` worktrees.
- Rewriting historic spec prose or ADR history beyond the corrected mechanics
  sentence.
- Adding a new concurrency lock for simultaneous `develop` checkouts.

## Testing

- Layer: harness Jest unit/fixture tests under `harness/tests/`.
- AC-001: `npm test -- harness/tests/finishFeature.test.ts`.
- AC-002: `npm test -- harness/tests/lintSpecs.test.ts` and `npm run lint:specs`.
- AC-003: `npm test -- harness/tests/lintDocs.test.ts` and `npm run lint:docs`.
- AC-004: `npm run lint:acceptance` and `npm run lint:specs`.
- AC-005: `npm run lint:docs` and review of `harness/HARNESS.md`.
- Full verification: `npm test -- harness/tests`, `npm run lint:all`, then `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `harness/lib/finishFeature.js` | Merge first, record cost row and branch-note removal on base |
| `harness/tests/finishFeature.test.ts` | Regression test for concurrent cost rows |
| `harness/checks/lint-specs.js` | Duplicate number rule and fence-stripped Understanding |
| `harness/tests/lintSpecs.test.ts` | Duplicate and fenced Understanding fixtures |
| `harness/checks/lint-docs.js` | Include `harness/HARNESS.md` in guidance scan |
| `harness/tests/lintDocs.test.ts` | Assert `HARNESS.md` is scanned |
| `harness/lib/sessionState.js` | Replace stale handoff skill message |
| `harness/README.md` | Link `HARNESS.md`, fix handoff finish wording |
| `harness/HARNESS.md` | Owner guide updated for the fixes |
| `harness/docs/WORKFLOW.md` | Finish ordering mechanics |
| `docs/adr/0019-harness-lifecycle-and-acceptance.md` | Corrected finish mechanics sentence |
| `specs/191-bpmn-context-menu/` | Renumbered spec and mockup |
| `specs/191-bpmn-context-menu/acceptance/bpmn-context-menu.*` | Updated spec/mockup paths |
| `specs/192-harness-audit-fixes/` | This spec, plan, tasks, checklist and review |
