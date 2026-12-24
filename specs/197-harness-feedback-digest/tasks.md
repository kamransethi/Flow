# Tasks: harness-feedback-digest

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Add `buildFeedbackDigest` to `harness/lib/sessionState.js`, wire it into `buildSessionContext`, and read the ledger in `harness/bin/session-start.js` (FR-001, FR-002)
- [x] T002 Extend `harness/tests/sessionStart.test.ts`: last 3 rows rendered, repeated id listed with its count, single-row id not listed, missing-file note (FR-001, FR-002, AC-001, AC-002)
- [x] T003 Add the closure convention to `harness/HARNESS.md` and `harness/docs/WORKFLOW.md`, mention the digest in `harness/README.md`, add the ledger-header sentence, and assert the convention in `harness/tests/factorySkills.test.ts` (FR-003, AC-003)

## Phase 2: Verification

- [x] T004 Run `npm run test:harness`, the focused checks, then `npm run gate` (FR-001, FR-002, FR-003, AC-001, AC-002, AC-003)
