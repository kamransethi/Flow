# Review: vsix-build-tuning

- **Base**: `6ec57ac` (`develop` at branch start); reviewed diff is the uncommitted working tree in the feature worktree.
- **Reviewer**: fresh bounded subagent (`general`, session `ses_d60595d14ffeBuKZQdKs9SMOrH`), read-only, <=35 calls.
- **Files inspected**: `.vscodeignore`, `.gitignore`, `package.json`, `package-lock.json`, `scripts/lib/packaging.js`, `scripts/lib/bundleBudgets.js`, `scripts/verify-build.js`, `scripts/package.js`, `scripts/package-release.js`, `scripts/release.mjs`, `scripts/build-extension.js`, `scripts/copy-plugins-to-dist.js`, `scripts/copy-skills-to-dist.js`, `src/__tests__/architecture/packaging.test.ts`, `bundleBudgets.test.ts`, `releaseScript.test.ts`, `specs/211-vsix-build-tuning/`.
- **Review result**: no critical or high findings; 2 medium and 5 low findings, all addressed below.

## Findings and resolutions

| Severity | Finding | Resolution |
| --- | --- | --- |
| Medium | `scripts/package-release.js:21-34` restored `package.json` only in `finally`; SIGINT/SIGTERM skipped it and left the manifest without `vscode:prepublish` (and `release.mjs` could leave swapped product identity on signal). | Added exit and SIGINT/SIGTERM/SIGHUP restore handlers to `scripts/package-release.js` and `restoreActiveTemporaryPackage` + signal handlers in `scripts/release.mjs`; architecture test asserts signal restore. |
| Medium | Standalone `npm run package:release` stripped prepublish without building, packaging stale `dist/`. | `scripts/package-release.js` now runs `build:release:no-test` by default; `--prebuilt` skips it only for the `vsix` script after `build:release` (tests included). `package.json` `vsix` passes `--prebuilt`; tests assert it. |
| Low | `dist/node_modules/@excalidraw/*/package-lock.json` and `tsconfig*.json` still shipped. | Added them to `NON_RUNTIME_FILE_PATTERN` in `scripts/build-extension.js`, `.vscodeignore` backstops, `FORBIDDEN_PACKAGE_PATHS` and tests. |
| Low | `scripts/verify-build.js` OpenFlowKit fix hint did not name the canvas build. | Hint now names `npm run build:ofk-canvas` and the pinned external checkout. |
| Low | `bundleBudgets.test.ts` measured directory entries with `statSync` and passed on an empty release dist. | Test now only runs on release output, sizes directories recursively, skips partial/stale dist when bundles are missing (`verify-build` enforces release completeness) and checks budgets when complete. |
| Low | `scripts/package.js` duplicated vsce flags. | It now uses shared `VSCE_PACKAGE_FLAGS` from `scripts/lib/packaging.js`. |
| Low | Source-string tests do not execute `package-release.js` against a failing vsce. | Kept unit-level `temporaryPackageText` test; added exit/finally assertions and a manual failure proof (`node scripts/package-release.js --prebuilt --definitely-invalid` exited 1 and left `package.json` byte-identical). A spawned-vsce Jest test would depend on the vsce binary and is deferred. |
| Low | `specs/211-vsix-build-tuning/tasks.md` and `checklist.md` were not yet updated. | Tasks and checklist updated before marking the spec Implemented. |

## Focused checks before review

- `npx jest src/__tests__/architecture/packaging.test.ts src/__tests__/architecture/bundleBudgets.test.ts src/__tests__/architecture/releaseScript.test.ts --runInBand` — 40 passed.
- Clean `npm run build:release:no-test` — `verify-build` passed; all runtime asset checks and budgets green.
- `npx vsce ls --no-dependencies` — clean root files, no forbidden paths.
- `node scripts/package.js` — packaged 1,222-file / 48.6 MB VSIX with no forbidden paths; then removed the ad-hoc artifact.
- `npm run package:release` (standalone, default build) — rebuilt, verified, packaged and lifecycle-moved a 1,217-file / 48.57 MB VSIX with no forbidden paths; README image links rewritten to `https://github.com/flux-software/Flow/raw/main/media/readme/hero.png`; then removed the artifact.
- `node scripts/package-release.js --prebuilt --definitely-invalid` — exited 1 and left `package.json` byte-identical (restore-on-error proof).

## Residual risk

- Release builds require the external OpenFlowKit checkout at the pinned commit path; verification now fails clearly when missing (intentional, documented).
- Signal restore is best-effort for hard kills (SIGKILL / power loss cannot run handlers); `git status` exposes a modified manifest and `package-release.js` restores on the next run.
- `bundleBudgets.js` values are a 2026-12-22 release snapshot with 10% KiB headroom; future bundle growth needs a deliberate re-measure with a `Ratchet-increase:` commit reason.
