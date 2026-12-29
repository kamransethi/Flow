# Tasks: public-tree-cleanup

**Input**: [spec.md](spec.md), [plan.md](plan.md)
**Status**: Implemented (2026-12-28)

## Phase 1: Freeze and backup

- [x] T001 Inventory refs, tags, worktrees, stashes, unpushed commits, dirty/ignored state and named local commits; verify remote refs match the freeze inventory; create and verify the private off-repo mirror + `--all` bundle (FR-004, AC-004)

## Phase 2: Tree cleanup

- [x] T002 Delete brief-1B paths and fix every dangling reference in docs, specs and state (FR-001, AC-001)
- [x] T003 Replace example copy in tests, theme harness/placemat, 208 files, presentation skills via generator, CHANGELOG and speckit examples; run themes Playwright and `acceptance:verify` for 001/208 (FR-002, AC-002)
- [x] T004 Add/rework fragment-built guards (`copyGuards` tracked-tree scan + fixture proof, `listingManifest`) and run focused Jest tests (FR-003, AC-003)
- [x] T005 Run `lint:all` doc/spec/acceptance checks, full gate through the queue on the cleanup worktree, and finish/push `develop` normally (FR-001, FR-002, FR-003, FR-005, AC-001, AC-002, AC-003, AC-005)

## Phase 3: History rewrite

- [x] T006 Rewrite all refs in a fresh mirror clone with filter-repo path deletion + phrase-level text/message replacements across develop, gh-pages and tags; record commit map and ref mapping (FR-004, AC-004)
- [x] T007 Confirm remote refs match freeze; force-push all rewritten refs/tags; fresh-clone verify all refs/messages/pickaxe; inventory/edit GitHub release notes and discussions; record residuals (FR-004, AC-004)

## Phase 4: Restore and finish

- [x] T008 Restore main checkout to rewritten `develop` and parked worktree branch to mapped commit, preserving ignored/local files and parked work; update live pointers, STATE, feedback, handoff and verification/history evidence (FR-005, AC-005)
- [x] T009 Run final full gate through the queue on the new HEAD, push, report backup path/deleted paths/mapping/verification/residuals without publish or secret reads (FR-005, AC-005)
