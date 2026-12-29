# Tasks: ofk-canvas-dev-build-fix

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Dev build fails loudly when it would omit the canvas; existing-bundle/skip opt-out; main-checkout/sibling source resolution (FR-001, FR-002)
- [x] T002 Creation refuses cleanly without the bundle; new files contain a valid empty OpenFlowKit document; actionable unavailable message (FR-003, FR-004, FR-005)
- [x] T003 Correct the Mac canonical clone path in AGENTS.md; CHANGELOG entry; escaped-defect log entry (FR-006)

## Phase 2: Verification

- [x] T004 Focused Jest: guards, provider, create handler (FR-001, FR-003, FR-004, AC-001, AC-002, AC-003)
- [ ] T005 Real builds: APPSERV worktree sibling-source build; Mac fetched-source build in the canonical clone (FR-001, FR-002, AC-001, AC-006)
- [ ] T006 Clean-profile Electron visual proof, Mac + APPSERV: slash /canvas creates + opens canvas; direct open renders canvas; screenshots viewed (FR-003, FR-004, AC-002, AC-004)
- [ ] T007 Full gate on branch, serial finish (merge, push, 0/0), sync Mac clone; verify AGENTS.md path (FR-006, AC-005, AC-006)
