# Tasks: crlf-lane-hygiene

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Add `.editorconfig` and explicit LF rules in `.gitattributes` (FR-001)
- [x] T002 Pin `core.autocrlf=false` and isolate system git config in shared harness helpers, Jest config and release/deploy/fetch children (FR-002, FR-003)
- [x] T003 Add shared `cleanGitEnv` and pass it from the four real-git suites (FR-003)
- [x] T004 Add lane-exit rules to `AGENTS.md` and `.opencode/agents/flow-wave.md` (FR-004)

## Phase 2: Verification

- [x] T005 Add `lineEndings.test.ts` and `laneHygiene.test.ts`; run real-git suites without parent `GIT_CONFIG_NOSYSTEM` (FR-001, FR-002, FR-003, FR-004, AC-001, AC-002, AC-003, AC-004)
- [x] T006 Run focused lints, flow-review and `npm run gate` (FR-001, FR-002, FR-003, FR-004, AC-001, AC-002, AC-003, AC-004)
