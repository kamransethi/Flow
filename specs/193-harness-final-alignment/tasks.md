# Tasks: harness-final-alignment

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: One ADR home

- [x] T001 Move the five `harness/docs/adr/` records into `docs/adr/`, delete `harness/docs/adr/` and its README, set `ADR_DIRS` and the catalog path in `harness/lib/adrCatalog.js`, regenerate the catalog inside the ADR home, and update `harness/gen/generate-adr-catalog.js`, `harness/checks/lint-docs.js`, `harness/evals/tasks/adr-for-decision.json`, `CONTRIBUTING.md`, `harness/HARNESS.md`, `harness/README.md`, `harness/docs/WORKFLOW.md` and historic spec prose so a tracked-file search for `harness/docs/adr` returns nothing live (FR-001, AC-001) <!-- lint-docs-ignore -->
- [x] T002 Write ADR 0029 with `amends: ["0019"]`, add 0029 to ADR 0019's `amendedBy`, and regenerate the index and catalog (FR-002, AC-002)
- [x] T003 Add the `adr:new` entry point in `harness/bin/` reusing the catalog id scan, with a new harness test covering next-id selection, front matter, taken ids and malformed names (FR-003, AC-003)

## Phase 2: Features own everything

- [x] T004 Move the seven features' acceptance manifests, checklists, evidence and screenshot folders into each owning spec's acceptance subfolder, update the path math in `harness/lib/acceptance.js` and `harness/checks/lint-acceptance.js`, delete `harness/acceptance/`, and update `harness/docs/ACCEPTANCE.md`, `harness/HARNESS.md`, `harness/README.md` and `AGENTS.md` (FR-004, AC-004) <!-- lint-docs-ignore -->
- [x] T005 Extend `harness/bin/start-feature.js` to record the owning spec in the worktree's git directory (inferred or explicit), make `harness/lib/finishFeature.js` append the run's cost row to the owning spec's cost file post-merge and refuse unassociated branches, pass the wave manifest spec through `wave:next`, retire `harness/state/COSTS.md`, and update `harness/tests/finishFeature.test.ts`, `harness/tests/waveCli.test.ts` and `harness/docs/WORKFLOW.md` (FR-005, AC-005) <!-- lint-docs-ignore -->
- [x] T006 Create the append-only feedback file under `harness/state/` with its header, add the finish-time friction row step to `.agents/skills/flow-build/SKILL.md`, `.opencode/agents/flow-wave.md`, `harness/HARNESS.md` and `harness/docs/WORKFLOW.md`, and assert the step in `harness/tests/factorySkills.test.ts` (FR-006, AC-006)

## Phase 3: Cheap local runners

- [x] T007 Add the documentation tier to `harness/lib/validation.js` and `harness/config/validation.json` (documentation lints plus harness Jest when every changed file is documentation), stamp the tier, amend ADR 0022, and prove selection and stamps in `harness/tests/validation.test.ts` and `harness/tests/gate.test.ts` (FR-007, AC-007)
- [x] T008 Empty `harness/config/waves.json` to wrapper settings only, removing the five done waves with their dangling specs/175-179 pointers, and keep `harness/tests/waveQueue.test.ts` and `harness/tests/waveCli.test.ts` green (FR-008, AC-008)

## Phase 4: Debt closure and router truth

- [x] T009 Delete the seven vendored skill folders and their `skills-lock.json` entries including stale `stop-slop`, and update `harness/README.md`'s skill inventory note (FR-009, AC-009)
- [x] T010 Backfill concrete `## Understanding` in `specs/185-harness-specs-evals/spec.md` and `specs/188-bpmn-editor-features/spec.md` from their recorded content, and empty `harness/checks/baselines/spec-understanding-baseline.json` (FR-010, AC-010)
- [x] T011 Record the transcript/independence grading rejection with its reason in `harness/evals/README.md` (FR-011, AC-011)
- [x] T012 Link `harness/HARNESS.md` from `AGENTS.md` with the acceptance and cost homes in the scope table, fix the `harness/githooks/pre-commit` echo, rewrite the records and layout tables in `harness/HARNESS.md` and `harness/README.md`, and prune `harness/state/STATE.md` Next of absorbed follow-ups (FR-012, AC-012)

## Phase 5: Verification

- [x] T013 Run the focused suites: `npm test -- harness/tests`, `npm run lint:docs`, `npm run lint:specs`, `npm run lint:acceptance`, `npm run lint:evals`, `npm run lint:adr-catalog` (the live manifest test in `harness/tests/waveQueue.test.ts` proves the empty wave queue; `npm run wave:next` in the main checkout reports no pending wave after merge) (FR-001–FR-012, AC-001–AC-012)
- [x] T014 Run `npm run lint:all` and `npm run gate` on the clean HEAD, then `npm run feature:finish`; its cost row lands in this spec's cost file and its friction row in the new feedback file (FR-001–FR-012, AC-013)
