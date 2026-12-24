# Implementation Plan: vsix-build-tuning

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-22

## Approach

- Clean `.vscodeignore` to an explicit exclusion list matching the repo, delete tracked VitePress cache/orphan walkthrough and ignore local caches; tighten the Excalidraw package copy filter so junk never reaches `dist/node_modules`.
- Extend `scripts/lib/packaging.js` forbidden patterns and `.vscodeignore` tests so `verify-build` catches regressions.
- Make package paths consistent: `package.js` stamps the version and temporarily removes `vscode:prepublish`, runs `build:release:no-test`, and packages with base URLs; `scripts/package-release.js` wraps `vsce package` for `package:release` with the same temporary prepublish removal, restores the manifest on exit/signals, and runs `build:release:no-test` unless `--prebuilt`; `release.mjs` drops `--no-rewrite-relative-links`, adds explicit base URLs and restores its temporary manifest on signals; `vsix` relies on one `build:release` while keeping tests.
- Re-baseline `BUNDLE_BUDGETS` from current release sizes (`ceil(measured * 1.1 / 1024) * 1024`); add `findMissingBundles` and use it in `verify-build`; add emitted runtime asset assertions.
- Remove stale `dev`/`repackage` scripts and move `@types/turndown` to devDependencies; refresh lockfile. `sharp` stays (optional runtime require in `@turbodocx/html-to-docx` for DOCX images).

## Architecture and contracts

- Layers: build/packaging scripts and architecture Jest tests only; no runtime source, message types or persisted state change.
- Reuse `scripts/lib/packaging.js` (`findForbiddenPackagedFiles`), `scripts/lib/bundleBudgets.js` (`checkBundleBudgets`, new presence helper), and `scripts/lib/releasePlan.js` (`temporaryPackageText`).

## Files and layers

- `.vscodeignore`, `.gitignore`, `.vitepress/cache/` (deleted), orphan integrations walkthrough (deleted).
- `scripts/lib/packaging.js`, `scripts/lib/bundleBudgets.js`, `scripts/verify-build.js`.
- `scripts/package.js`, `scripts/package-release.js`, `scripts/release.mjs`, `scripts/build-extension.js`, `package.json`, `package-lock.json`, `knip.json`.
- `src/__tests__/architecture/packaging.test.ts`, `bundleBudgets.test.ts`, `releaseScript.test.ts`.
- Spec, handoff and feedback artifacts under `specs/211-vsix-build-tuning/` and `harness/state/`.

## Risks and out of scope

- Budgets are re-baselined upward where bundles grew (CLI, extension, panels); stale loose budgets (`webview.js`, `graph.js`) are tightened. Future bundle growth still needs deliberate budget edits.
- Release builds now require the pinned OpenFlowKit canvas checkout; without it `verify-build` fails with an actionable message instead of silently shipping an incomplete canvas.
- `.vscodeignore` no longer needs dist whitelist negations; keep `dist/` unignored as runtime output. `media/readme/**` ships no longer, so README rewrite must stay enabled on every packaging path.
- Out of scope: publishing, Marketplace config, vendoring OpenFlowKit source, UI changes.
