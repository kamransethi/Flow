# Tasks: comments-slash-validation

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Author write-back and slash contract

- [x] T001 Add first-run author write-back via `UPDATE_SETTING`, local prefill, failure notice, edit/different-author protection, and copy/schema updates (FR-001, FR-002, FR-012; AC-001)
- [x] T002 Make slash range consumption dispatcher-owned, remove `IGNORES_RANGE`, make `startCommandChain` focus-only, and declare `slashRange: "self"` for the three validate/anchor commands (FR-005; AC-003)
- [x] T003 Add the registry-enumerated slash dispatcher behavioural test and static guard, plus file/image suggestion item coverage (FR-006; AC-003)

## Phase 2: Comment visual and evidence

- [x] T004 Rebuild the comment NodeView and CSS in the warm highlight form with icon, initials chip, inline author + text pill with ellipsis truncation, states and print/presentation handling (FR-003; AC-002)
- [x] T005 Extend Playwright review-comments for `/comme`, author prefill/cancel, inline text visibility/truncation and visual distinctness; capture and review light/dark evidence screenshots (FR-004, FR-007; AC-002, AC-003)

## Phase 3: Validation loop and docs

- [x] T006 Implement dated `lint:specs` rules, scaffold metadata, default-state/default-off checks and escaped-defect log validation (FR-008, FR-009; AC-004)
- [x] T007 Seed `harness/state/escaped-defects.json` with the three hand-test escapes and add harness fixture tests for both sides of the date and linked paths (FR-009; AC-004)
- [x] T008 Document validation loop, finish-report order, slash contract in ADR 0013 and AGENTS pointers; update user docs and CHANGELOG (FR-010, FR-011; AC-005)
- [x] T009 Run focused tests, whole-tree `lint:specs`/`lint:acceptance` (refresh affected evidence), flow-review, full `npm run gate` and write handoff (FR-010, FR-011; AC-005)
