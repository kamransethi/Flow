# Tasks: release-and-push

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Identity and rename

- [x] T001 Rebrand package/extension identity and URLs to `flux-software.flow` / `flux-software/Flow` and remove current-tree personal-name text (FR-001, AC-001)
- [x] T002 Update affected service, URL, installer, packaging and fixture tests for the new identity (FR-001, FR-008, AC-001)

## Phase 2: Auto-push lifecycle

- [x] T003 Add shared git push helper and wire push into `finish-feature`, `wave-finish` and `chain-next` with recovery errors (FR-002, AC-002)
- [x] T004 Update `AGENTS.md`, `WORKFLOW.md`, `flow-wave.md` permissions/instructions and harness tests for auto-push (FR-002, AC-002)

## Phase 3: Release pipeline

- [x] T005 Add release credential loader and product-ID/plan helpers with tests (FR-003, FR-004, AC-003, AC-004)
- [x] T006 Rework `scripts/release.mjs` preflight, docs/dependency checks, dry-run commit list, product-ID set, multi-identity VSIX build, push/tag/GitHub Release, Marketplace/Open VSX publish and recovery output (FR-003, FR-004, FR-005, AC-003, AC-004, AC-005)
- [x] T007 Add `ovsx` devDependency, fix `release-docs.yml` trigger, add `flow-release` skill, docs/README and ADR; record docs/changelog workflow (FR-005, FR-006, FR-007, AC-006, AC-007)

## Phase 4: Verification and closeout

- [x] T008 Run focused harness/unit tests, fix failures, run `flow-review`, update spec/plan/files list and mark tasks/spec implemented (FR-008, AC-008)
- [x] T009 Run `npm run gate` until green, record harness feedback and finish the feature worktree (FR-008, AC-008)
