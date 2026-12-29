---
id: "0012"
title: "Dead-code, dependency and lint-ratchet gates"
status: active
date: "2026-10-16"
---

# ADR 0012 — Dead-code, dependency and lint-ratchet gates

## Rule

**Dead files and dependencies.** A file that nothing reachable imports fails `precommit`. Every esbuild bundle entry point must be listed in `knip.json` `entry` (marked `!` for production), or its files show as unused.

- `lint:dead-code` runs `knip --include files,dependencies,devDependencies,unlisted,unresolved`, so an undeclared import or an unused dependency fails `precommit`. `npm run knip` prints the full advisory report (unused exports and types); it is not blocking.
- Every package the code imports is declared in `package.json`, and every declared dependency is imported. `npm ci` and a plain `npm install` must work without flags.
- Deleting the last importer of a file means deleting the file or wiring it in.
- Import ProseMirror through `@tiptap/pm/{model,state,view}`, never bare `prosemirror-*`, so there is exactly one copy of the schema classes.
- Add a package to `knip.json` `ignoreDependencies` only when knip cannot see its use, and record the reason here. Current reasons:
  - `@xmldom/xmldom`: deliberate optional `require` fallback in `excalidrawHandler.ts`.
  - `@codemirror/language`, `@codemirror/view`: kept declared so the CodeMirror packages share one hoisted copy.
  - `sharp`: external, copied by `build-extension.js`.
  - `yjs`, `y-protocols`: peers of collaboration packages that `build-webview.js` stubs.
  - `@iconify-json/*`: read by path in `scripts/lib/iconAssets.js`.
  - `@tailwindcss/cli`, `tailwindcss`: CLI binary and CSS `@import`.
  - eslint/prettier plugins and configs: loaded by name from `eslint.config.js`.
- Use npm `overrides` in `package.json` for upstream packaging bugs, and remove them when upstream fixes the bug:
  - `@ironcalc/workbook` -> `react-i18next: $react-i18next` (use the project's version).
  - Each unpublished `@ironcalc/nodejs-*-musl` package is aliased to its published gnu twin at the same version; npm skips the gnu twins on musl via `libc`, and only the tests use them now (the host uses the wasm build, ADR 0014).

**Lint ratchets.** A rule that already has violations ships with a shrink-only baseline. Today's debt is listed per file (or per file as a count) in `harness/checks/baselines/architecture-baseline.json`. A new violation fails, a count above its entry fails, and an entry that no longer applies (the file is clean, or its count fell) fails as stale until it is lowered or removed. The list can only fall. Fixing debt means deleting its baseline line in the same commit.

| Rule | Checked by | Baseline key |
|---|---|---|
| ProseMirror only via `@tiptap/pm/*` | ESLint `no-restricted-imports` | none (clean) |
| `child_process` only in `src/core/graph/uvRuntime.ts` and `src/core/graph/toolProbe.ts` (plus baselined older files) | ESLint `no-restricted-imports` | `eslint:child-process` (files) |
| No explicit `any` in production code | ESLint `@typescript-eslint/no-explicit-any` | `eslint:no-explicit-any` (counts) |
| Production files at most 800 lines, blank lines and comments counted | ESLint `max-lines` | `eslint:max-lines` (today's line count is the file's ceiling) |
| No `console.*` in `src/webview/**` | ESLint `no-console` | `eslint:no-console` (counts) |
| No raw `.postMessage(` outside `postTypedMessage` / `postToWebview` | `lint:arch` `raw-post-message` | same (counts) |
| No string-literal `type:` in a sent message object | `lint:arch` `literal-message-type` | same (counts) |
| `vscode.window.show{Information,Warning,Error}Message` only in `notifications.ts` | `lint:arch` `show-message` | same (files) |
| `createOutputChannel` only in `core/logger.ts` and the ADR 0010 files | `lint:arch` `output-channel` | none (allow-list) |
| No tracked `zz-*` or `*debug*.spec.*` files | `lint:arch` `debug-spec` | none (clean) |
| A tracked file never imports an untracked one | `lint:untracked-imports` (`harness/checks/check-untracked-imports.js`), in `lint:all` and the pre-commit hook | none |
| Each shipped bundle within its byte budget | `scripts/verify-build.js` (release builds) | `scripts/lib/bundleBudgets.js` |

ESLint cannot express a count ceiling or a stale entry, so `eslint.config.js` reads the `eslint:*` keys to exempt those files and `lint:arch` rule `eslint-baseline` holds the lists honest: it fails when an exempted file no longer needs the exemption, or when a counted exemption (console, `any`) grows. Counting is in `harness/lib/ratchetCounts.js` so a baseline is regenerated with the same code that checks it; the console and `any` ceilings are counted by running the ESLint rule itself (`Linter` with only that rule on), so a ceiling equals what ESLint would report with the exemption removed.

- **Raising a ratchet needs a reason.** `npm run lint:ratchet-increase` compares `harness/checks/baselines/architecture-baseline.json` and the budgets in `scripts/lib/bundleBudgets.js` with the merge base against `develop` (or `main`). Any value that rose, or a new non-zero entry, fails unless a commit on the branch carries a `Ratchet-increase: <reason>` line (or `RATCHET_INCREASE_REASON` is set). The check is part of `lint:all`.
- **Typed host sends.** `postToWebview<T extends keyof HostToWebviewPayloadMap>(webview, type, payload)` in `src/core/postToWebview.ts` is the host twin of `postTypedMessage`: a wrong key or payload is a compile error, it posts `{ ...payload, type }` (the type cannot be overridden) and returns the `postMessage` result. `src/editor/messageRouter.ts` re-exports it. It is in `src/core/` so services and features use it without importing the editor layer.
- **Bundle budgets** are the release-build size plus 10 percent, rounded up to the next KiB. A new bundle has no budget and fails until one is added; raising a budget is a reviewed edit with a reason.
- **Exemptions that are not baselines.** Test code (`src/__tests__/**`, `src/__mocks__/**`) is outside `no-explicit-any`, `max-lines` and the `child_process` ban: mocks need `any`, fixtures spawn git and ESLint. The ProseMirror ban applies to tests too.

## Enforcement

`npm run lint:dead-code` (`knip`, configuration in `knip.json`), `npm run lint`, `lint:arch`, `lint:untracked-imports`, `lint:ratchet-increase`, `verify-build`, all via `npm run precommit` (`lint:all`) as applicable. Jest: `architecture/eslintRatchets.test.ts` (rules fire on fixtures through the real `eslint.config.js`; no stale exemption), `architecture/lintArchitectureRatchets.test.ts` (each `lint:arch` rule on fixture trees, rise and stale cases), `architecture/untrackedImports.test.ts`, `architecture/bundleBudgets.test.ts`, `core/postToWebview.test.ts` (runtime and compile-time), `architecture/lintRatchetsDocs.test.ts` (AGENTS.md lists the rule ids), `architecture/ratchetIncrease.test.ts`. <!-- lint-docs-ignore -->

## Why

`lint:arch` checks import direction, not whether a file is imported at all, so dead files (never-registered extensions, stubs kept alive only by `jest.mock`) accumulated. The extension ships several bundles whose entry points live in `scripts/build-*.js` rather than `package.json`, so knip needed them declared. Transitive-only imports can vanish or change on any upstream bump, dead dependencies bloat installs, and overrides keep clean checkouts installable despite upstream packaging bugs. The reassessment found that invariants written only in prose were the ones already broken, and `develop` once went red because a tracked file imported an untracked one. A rule that would fail on day one is never switched on; a baseline lets it start enforcing for new code at once while making old debt visible and countable, and the stale check stops the baseline from quietly hiding fixed debt. The ratchet-increase check stops a count or budget from being raised by hand in an unrelated commit with every other gate green.

## Consequences

- A new bundle needs its `knip.json` entry; the failure is the intended reminder.
- The advisory export report is the backlog for cleanup; promote a category to blocking once it reaches zero.
- Releases are unaffected: `vsce package --no-dependencies` ships only the esbuild bundles. `@radix-ui/*` peer warnings via `@ironcalc/workbook` are warnings only and disappear when ironcalc updates.
- Shrinking a file below its recorded size, or removing a `console.*` or `any`, needs the baseline lowered in the same change; `lint:arch` names the entry.
- The `any` and `console.*` counts are text counts (comment lines skipped), so a string such as `": any"` can count; the stale check keeps that from growing the list.
- Budgets catch a large regression in a release build only; debug builds are unminified and not checked.
- The `prosemirror-tables` package is no longer a direct dependency; it is still installed as a dependency of `@tiptap/pm`, which `editor.vendor.css` relies on for its stylesheet.

