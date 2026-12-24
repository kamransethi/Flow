# Tasks: Superpowers discipline on the Flow software factory

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Context and test-first contracts

- [x] T001 Restore session/worktree context, trace the current scaffold/lint/eval implementations, inventory actual legacy spec-kit violations, and record any plan mismatch without expanding scope (FR-001, FR-002)
- [x] T002 Add failing scaffold and Understanding lint/baseline fixtures, including missing, empty, placeholder, exempt, stale and malformed-baseline cases; observe the new assertions fail (FR-004, FR-011, AC-004)

## Phase 2: Executable harness changes

- [x] T003 Add Understanding and Approaches considered to the spec scaffold, implement the dedicated shrink-only Understanding baseline and validation, populate only genuine legacy entries, and make focused tests plus real-tree `lint:specs` green (FR-003, FR-004, AC-003, AC-004)

## Phase 3: Interaction discipline and routing

- [x] T004 Update `flow-build` with paraphrase-before-plan, durable Understanding/approaches, debug/review precedence and exact-HEAD completion proof (FR-003, FR-007, AC-003)
- [x] T005 Create `flow-debug` with reproduction, root-cause isolation, regression evidence, a docs-defect exception and return to the normal build flow (FR-005, AC-005)
- [x] T006 Create `flow-review` with mandatory shared/security/harness triggers, one bounded fresh reviewer, `review.md`, blocking severities and stated independence limits (FR-006, AC-006)
- [x] T007 Update wave completion parity, root skill routing and harness map; keep new Flow-owned skills outside `skills-lock.json` and add focused static documentation-contract assertions (FR-002, FR-007, FR-011, AC-007)

## Phase 4: Decision and evaluation records

- [x] T008 Add ADR 0027, amend ADR 0019, record alternatives and enforcement limits, regenerate the ADR index/catalog, and pass its generated check plus `lint:docs` (FR-001, FR-009, AC-001)
- [x] T009 Add three unique artifact-based eval tasks for Understanding, debug reproduction records and review artifacts; document their non-transcript/non-temporal limits and pass eval validation (FR-010, FR-011, AC-008)

## Phase 5: Documentation slimming

- [x] T010 Compress `STATE.md` to at most 40 physical lines without losing unique decisions/open work, add the focused line-count assertion, and de-duplicate AGENTS/WORKFLOW/README passages according to canonical ownership while keeping all references and rules valid (FR-002, FR-008, AC-002)

## Phase 6: Review, verification and finish

- [x] T011 Run focused new tests, the full harness Jest suite, docs/spec/eval lints and ADR catalog check; fix every failure at its root cause and confirm no new baseline debt or out-of-scope files (FR-011, AC-009)
- [x] T012 Commit the implementation, obtain one bounded fresh-agent review of the complete harness diff, retain `review.md`, resolve/re-review blocking findings and record residual risk (FR-006, FR-012, AC-006)
- [x] T013 Check all completed tasks and checklist items, move the spec through In validation to Implemented only with evidence, run a green exact-HEAD gate, and finish through `feature:finish` with merge, cost record, tests and cleanup (FR-012, AC-010)
