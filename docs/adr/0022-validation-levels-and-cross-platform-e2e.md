---
id: "0022"
title: "Tiered validation levels and cross-platform E2E"
status: active
date: 2026-12-20
amends: ["0019"]
amendedBy: ["0030"]
---

# ADR 0022 — Tiered validation levels and cross-platform E2E

## Rule

**Gate levels come from a manifest.** `harness/config/validation.json` lists the always-on levels (`build:debug`, `lint:all`, Jest, Playwright `@smoke`, E2E `@smoke`), path rules that add levels (`test:visual` for `src/webview/` and `src/shared/` changes), and the documentation tier (ADR 0030: documentation-only changes run the doc lints and `test:harness` instead of the always-on levels). `harness/lib/gate.js` derives the required levels for the branch's changed files against the base, runs each in order, and stamps the clean HEAD with per-level results, tier and platform. `finish-feature` trusts a stamp only when it covers the required levels on that HEAD and platform. The release gate `npm run gate:release` (used by `scripts/release.mjs`, the release pre-push hook and `scripts/package.js --full`) runs full Playwright and full E2E.

**E2E runs on Windows and macOS.** `src/__tests__/e2e/helpers/launch.ts` resolves VS Code from `FLOW_VSCODE_PATH`, then per-platform install paths, clears `ELECTRON_RUN_AS_NODE` from the child environment, and exports the platform `MOD` key for shortcut chords. `playwright.e2e.config.ts` and the E2E helpers treat `npm run test:e2e:record` as recording without POSIX `VAR=value` prefixes. E2E specs tag the mandatory gate subset `@smoke`; the full suite stays untagged. Visual baselines may exist per platform (`<arg>-chromium-<platform>.png`); `src/__tests__/playwright/visualBaselines.ts` matches the running platform, so Windows runs against committed Windows baselines rather than skipping.

## Enforcement

`harness/tests/gate.test.ts` covers required steps, per-level results, the stamp's platform/required-level check and UI path additions; `harness/tests/validation.test.ts` covers the manifest rules; `harness/tests/finishFeature.test.ts` covers the gate before merge. The hooks, `harness/bin/start-feature.js` and the docs (`AGENTS.md`, `harness/docs/WORKFLOW.md`, `harness/docs/TESTING.md`) must name the same commands and paths; `lint:docs` resolves the doc paths.

## Why

The gate only ran build, lint and Jest, so Playwright and E2E could be skipped and "matched to the change" was prose. E2E hardcoded the macOS VS Code path and modifier key, and the docs used POSIX-only environment syntax, so the real extension could not be launched on Windows at all. Per-level stamps with platform plus a change-aware UI rule make the required evidence explicit and checkable, while `@smoke` keeps the mandatory E2E tier affordable and full Playwright/E2E protect releases.

## Consequences

- `npm run gate` runs ESLint/typecheck/guardrail lints, Jest, Playwright smoke and E2E smoke; webview/shared changes also run visual comparison. Full Playwright and full E2E run in `gate:release`.
- Existing macOS visual baselines stay valid; a new platform needs its own reviewed baseline set generated with `--update-snapshots`.
- `FLOW_VSCODE_PATH` overrides VS Code discovery when it is installed somewhere non-standard.

## Alternatives rejected

- Full E2E on every gate: too slow for normal feature loops; `@smoke` covers the core wiring and releases run everything.
- Visual baselines on macOS only and skipped elsewhere: UI regressions passed silently on Windows.
- A GitHub Actions matrix: remote CI is not in place; the local gate and stamp stay the authority.
