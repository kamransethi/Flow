# Tasks: vsix-build-tuning

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Clean `.vscodeignore`, add the root VitePress cache ignore, delete tracked `.vitepress/cache` and the orphan integrations walkthrough, and tighten `copyExcalidrawAddon` filtering (FR-001, AC-001)
- [x] T002 Extend `scripts/lib/packaging.js` forbidden packaged paths and update `verify-build` packaged-file guard (FR-002, AC-002)
- [x] T003 Fix `scripts/package.js` to run the complete release build once, suppress prepublish while packaging, use base URLs and remove stale `dev`/`repackage` scripts (FR-003, AC-003)
- [x] T004 Add `scripts/package-release.js` (fresh standalone build, `--prebuilt` for vsix, signal-safe manifest restore), update `release.mjs` / `package.json` packaging flags to rewrite README links with blob/raw base URLs, and make `vsix` build once (FR-004, FR-005, AC-004, AC-005)
- [x] T005 Re-baseline `BUNDLE_BUDGETS`, add missing-bundle detection, and extend `verify-build` runtime asset assertions including OpenFlowKit canvas and plugins (FR-006, AC-006)
- [x] T006 Keep `sharp` dependency/external/knip ignore documented for DOCX images, move `@types/turndown` to devDependencies, and refresh the lockfile (FR-007, AC-007)
- [x] T007 Update/extend architecture tests for forbidden paths, `.vscodeignore`, budget presence and packaging flags (FR-008, AC-008)

## Phase 2: Verification

- [x] T008 Run focused Jest architecture tests, a clean release build with `verify-build`, inspect `npx vsce ls`/packaged VSIX, run `node scripts/package.js`, and run `npm run gate` (FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007, FR-008, AC-001, AC-002, AC-003, AC-004, AC-005, AC-006, AC-007, AC-008)
