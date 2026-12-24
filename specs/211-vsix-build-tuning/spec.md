# Feature Specification: vsix-build-tuning

**Spec**: `specs/211-vsix-build-tuning`
**Mockup**: `(manual)`
**Created**: 2026-12-22
**Status**: Implemented (2026-12-22)
**Workflow**: spec-kit

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: Re-tune the VSIX ignore rules, verification guard, release budgets and packaging scripts so a clean release build is complete, passes `verify-build`, ships no development/scratch files, and rewrites README links correctly.
- **Scope**: `.vscodeignore`, `.gitignore` and tracked cache/orphan cleanup; `scripts/verify-build.js`, `scripts/lib/packaging.js`, `scripts/lib/bundleBudgets.js`, `scripts/package.js`, `scripts/release.mjs`, new `scripts/package-release.js`, `scripts/build-extension.js`, `package.json` scripts/dependencies, `package-lock.json`, architecture tests, and the owning spec/handoff artifacts.
- **Assumptions / exclusions**: No application features or UI change; no `.vsix` is published; OpenFlowKit canvas stays built from the pinned external checkout and release verification now fails clearly when it is missing. `media/readme/**` may leave the VSIX because README links are rewritten to repository URLs. The existing 2026-12-22 release measurements are the baseline for the 10% KiB headroom budget policy. Code fact-check correction: `sharp` is not unused — `@turbodocx/html-to-docx` optionally requires it for DOCX image conversion — so it stays a dependency, external and knip ignore; only the stale `@types/turndown` placement changes.
- **Confirmed paraphrase**: Owner reviewed the validation findings and asked to spec, plan and fix all of them: forbidden VSIX contents, broken `npm run package`, duplicated prepublish builds, README rewrite regression, stale budgets and verify-build asset gaps, stale scripts/dependencies, and tests for each guard.

## Approaches considered

- **Option 1**: Patch only `.vscodeignore` and raise the CLI budget. Fast, but leaves `package.js` broken, double builds, unguarded missing assets and stale dependencies.
- **Option 2**: Keep each build script self-contained and add shared helpers/guards (`packaging.js`, `bundleBudgets.js`, `package-release.js`) used by the release and local packaging paths. Touches more files but makes each fix enforced by a test or verify check.
- **Chosen**: Option 2. Reuse `scripts/lib/packaging.js` and `scripts/lib/bundleBudgets.js` as the single sources for forbidden paths and budget checks; reuse `scripts/lib/releasePlan.js`'s `temporaryPackageText` to suppress vsce prepublish during packaging.

## Problem

The repo gained CLI, OpenFlowKit canvas, PDF, Office, spreadsheet, form and DMN surfaces and lost older features. As a result `npm run build:release` fails on the CLI budget, `.vscodeignore` ships `.codegraph` (126 MB), `.vitepress` cache, dev files and README media, `npm run package` omits the CLI build and fails in `verify-build`, `npm run vsix` builds twice, release packaging disables README relative-link rewriting, and verify-build does not assert several emitted runtime assets or every budgeted bundle.

## User scenarios

- As a releaser, I want `npm run build:release` and `npm run package` to complete once, produce a complete VSIX and fail loudly if an emitted runtime asset or expected bundle is missing.
- As a maintainer, I want `npm run verify-build` to reject dev-only files (local indexes, caches, README media, dev configs) so they cannot leak into a Marketplace package.
- As a Marketplace visitor, I want README images and links to resolve to the repository instead of broken relative URLs.

## Requirements

- **FR-001**: `.vscodeignore` excludes `.codegraph/**`, `.vitepress/**`, `.vscode/**`, `media/readme/**`, `media/emoji-data.json`, dev root files (`AGENTS.md`, `SECURITY.md`, `.dependency-cruiser.cjs`, `opencode.json`, `skills-lock.json`) and unwanted `dist/node_modules` junk, removes stale/no-op rules, and keeps all runtime assets shipping. Tracked `.vitepress/cache` and the orphan integrations walkthrough (`media/walkthrough/integrations.md` <!-- lint-docs-ignore -->) are removed and `.gitignore` ignores `.vitepress/`.
- **FR-002**: `scripts/lib/packaging.js` forbidden packaged paths cover the dev-only files/caches/media and `verify-build` rejects them from `vsce ls`; architecture tests assert the guards and `.vscodeignore` patterns.
- **FR-003**: `npm run package` (and `package:smoke|full|test-settings`) wipes `dist/`, runs the complete release build including CLI and OpenFlowKit canvas, verifies it, and packages once without `vscode:prepublish` rebuilding it. The stale `dev` and `repackage` npm scripts (pointing at removed script files) are removed from `package.json`.
- **FR-004**: All packaging commands (`release.mjs`, `package:release`, `package.js`) rewrite relative README links to the repository with explicit content `/blob/main` and image `/raw/main` base URLs; no command passes `--no-rewrite-relative-links`.
- **FR-005**: `npm run vsix` runs one release build (with its round-trip test) and passes `--prebuilt` to package without a second prepublish build; standalone `npm run package:release` builds (`build:release:no-test`) before packaging; `scripts/package-release.js` suppresses prepublish only while its `vsce` child runs and restores `package.json` on errors, exit and signals; `release.mjs` restores its temporary product manifest on signals too.
- **FR-006**: Bundle budgets are re-baselined to the 2026-12-22 release sizes with 10% headroom rounded up to the next KiB, `verify-build` fails when any budgeted bundle/directory is absent, and `verify-build` asserts emitted runtime assets (PDF worker, Office wasm, Excalidraw fonts, dictionary files, wasm files, CLI sql wasm, mermaid/emoji data, OpenFlowKit canvas, plugins) are present.
- **FR-007**: `sharp` stays a runtime dependency, esbuild external and knip ignore because `@turbodocx/html-to-docx` optionally requires it for DOCX images (documented in `build-extension.js`); `@types/turndown` moves from dependencies to devDependencies and `package-lock.json` matches.
- **FR-008**: Focused tests cover forbidden packaged files, `.vscodeignore` entries, budget presence checks and packaging script flags; a fresh clean release build passes `npm run verify-build` and the resulting VSIX contains no forbidden paths.

## Clarifications

- None.

## Acceptance criteria

- **AC-001** (FR-001): `npx vsce ls --no-dependencies` from a fresh release build lists none of the excluded dev paths, removes the VitePress cache/orphan walkthrough from git, and still lists all runtime assets (fonts, wasm, CLI, skills, plugins, OpenFlowKit canvas, icons).
- **AC-002** (FR-002): `packaging.test.ts` and `verify-build` reject each new forbidden path; `.vscodeignore` includes the new patterns and omits the stale `.harness/**`/`semantic-index-worker`/no-op negation entries.
- **AC-003** (FR-003): A clean `node scripts/package.js` completes and produces a `.vsix`; `package.json` no longer has `dev`/`repackage`; script inspection shows the full release build and no duplicate prepublish rebuild.
- **AC-004** (FR-004): Script inspection/tests show no `--no-rewrite-relative-links` and explicit blob/raw base URLs in all three packaging paths.
- **AC-005** (FR-005): `npm run vsix` builds once and passes `--prebuilt`; standalone `package:release` runs the release build; `package-release.js` and `release.mjs` register signal/exit restore and a failing `package-release.js` run leaves `package.json` byte-identical; unit test covers `temporaryPackageText` behavior and script restore.
- **AC-006** (FR-006): `verify-build` passes on a fresh release build, fails on a missing budgeted bundle (unit-tested helper) and asserts the listed emitted runtime assets; `bundleBudgets.js` rows match current release sizes plus 10% KiB headroom.
- **AC-007** (FR-007): `sharp` remains in dependencies/externals/knip ignore with the fact-check note, `@types/turndown` is in devDependencies only, and `npm ls --depth=0` is clean.
- **AC-008** (FR-008): The focused Jest architecture tests pass, the release build verify passes, the packaged file list is clean, and `npm run gate` is green.

## Out of scope

- Publishing the VSIX or changing Marketplace credentials.
- Adding UI or app behavior changes.
- Vendoring the external OpenFlowKit canvas source into the repo.

## Testing

- Layer: Jest unit tests in `src/__tests__/architecture/` (`packaging.test.ts`, `bundleBudgets.test.ts`, `releaseScript.test.ts`), plus `npm run build:release:no-test` / `npm run verify-build` / `npx vsce ls --no-dependencies` / `node scripts/package.js` release validation.
- Proof: `npm test -- src/__tests__/architecture/packaging.test.ts src/__tests__/architecture/bundleBudgets.test.ts src/__tests__/architecture/releaseScript.test.ts`; release build verify; `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `.vscodeignore` | VSIX exclusion rules |
| `.gitignore` | Ignore local caches (`codegraph`, `.vitepress`) |
| `scripts/lib/packaging.js` | Forbidden packaged-file patterns |
| `scripts/lib/bundleBudgets.js` | Re-baselined budgets and missing-bundle helper |
| `scripts/verify-build.js` | Asset/bundle presence checks |
| `scripts/package.js` | Local VSIX build path |
| `scripts/package-release.js` | Prepublish-suppressing vsce wrapper |
| `scripts/release.mjs` | Release vsce flags |
| `scripts/build-extension.js` | Document why `sharp` stays external; copy filter |
| `package.json`, `package-lock.json` | Script cleanup; move `@types/turndown` to devDependencies |
| `knip.json` | Unchanged (`sharp` stays ignored for the DOCX optional require) |
| `src/__tests__/architecture/packaging.test.ts`, `bundleBudgets.test.ts`, `releaseScript.test.ts` | Regression tests |
| `.vitepress/cache/` (deleted), deleted integrations walkthrough | Delete tracked stale artifacts |
