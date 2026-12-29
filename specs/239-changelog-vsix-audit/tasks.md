# Tasks: changelog-vsix-audit

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Audit and changelog

- [x] T001 Audit all published copies and current packaging: hashes/sizes, contents, manifest refs, dependencies, .md inventory (FR-001, AC-001)
- [x] T002 Complete CHANGELOG.md `[Unreleased]` truthfully and keep changelogCut/copyGuards/listingManifest green (FR-002, AC-002)
- [x] T003 Build candidate VSIX 2026.12.2801 (repo version unchanged), verify packaged changelog fixed and audit clean (FR-003, AC-003)
- [x] T004 Run clean-profile install smokes for published 2026.12.2701 and candidate (FR-004, AC-004)
- [x] T005 Write decision packet A/B/C with exact version/evidence; no publish (FR-005, AC-005)
- [x] T006 Fix release build eager-JS overrun via UTF-8 esbuild charset + guard test (FR-006, AC-006)

## Phase 2: Verification

- [x] T007 Run full gate through FIFO queue, commit, finish, push (FR-005, AC-005, FR-006, AC-006)
