# Lane B — Flow Sheets (spec 231) RC hardening + VSIX smoke — 2026-12-29

**Status**: Branch ready; stopped for Machine Sync finish token. No publish, post, claim, email, merge to `develop`, push to `develop` or `feature:finish` was performed. Work stayed in the Lane B worktree/branch; the main checkout's staged Phase 0 files were not touched.

**Branch**: `lane-b-sheets-rc-hardening` from fresh `origin/develop` `5c697c8b8177233869fa0b47d4b113344f5938d8`, then integrated with the new `origin/develop` `fa4bac08af7a20f9f8a063fa6869dcb6a230f1ea` (20 commits, spec 221 Constellation Bloom) via merge commit `5106a92` in this worktree only; the merge had no conflicts. The new base is `fa4bac0`.

## Inventory

| Item | Finding |
| --- | --- |
| `origin/develop` (initial) | `5c697c8b8177233869fa0b47d4b113344f5938d8` (`chore(state): record the cost of docs-phase0-leaks`) |
| `origin/develop` (integrated) | `fa4bac08af7a20f9f8a063fa6869dcb6a230f1ea` (`chore(state): record the cost of graph-2d-return`); 20 commits integrated by merge commit `5106a92` with no conflicts, package version unchanged (`2026.12.2701`). |
| Specs present | `specs/231-sheet-first`, `specs/235-performance-lazy-loading`, `specs/239-changelog-vsix-audit`, `specs/241-docs-phase0-leaks` |
| Package version | `2026.12.2701` in `package.json`; unchanged on the branch (VSIX build stamped `2026.12.2901` for packaging only and restored) |
| Old pre-rewrite fixes `3e6bbb5` | Not present in the rewritten history (`git cat-file -t 3e6bbb5` failed). Equivalents are already on `origin/develop` in `0c949de` (`fix(sheet): unblock dev VSIX build and IronCalc translucent colors (spec 231)`): `scripts/lib/bundleBudgets.js` sheet-panel budgets (now lines 60-61) and the 8-digit-hex blend in `src/webview/spreadsheet-panel/sheetModelBuilder.ts` with its regression test in `src/__tests__/webview/spreadsheet-panel/sheetModelBuilder.test.ts`. Nothing re-applied; no new regression test needed. |
| Other local branches/worktrees (read-only) | `listing-fix-227` (`6d1ea6f`) and `lockfile-ci-fix` (`f502c01`) have no commits ahead of `origin/develop` touching sheet paths; no stashes; main checkout kept its staged Phase 0 files (`harness/state/STATE.md`, `harness/state/handoffs/2026-12-28-docs-phase0-leaks.md`, `specs/241-docs-phase0-leaks/{checklist,spec,tasks,verification}.md`) untouched. |

## Docs and changelog truth

- `CHANGELOG.md` `[Unreleased]` claims were checked against the tree: Flow Sheets (conditional formatting, derived read-only cells, mapped-cell overlay editing, mtime conflict stop, exact-byte undo, `flow.sheet.identity` + Use Git name, labelled snapshot CSV) matches `src/webview/spreadsheet-panel/sheetModelBuilder.ts`, `src/webview/spreadsheet-panel/SheetApp.tsx`, `src/editor/handlers/sheetHandler.ts`, `src/config/sheetSettings.ts` and the focused tests; Flow Home (Beta) (Share status strip, Share card with Get latest / Save & share / History, Needs attention above collapsed Workspace health) matches `src/webview/home-panel/FlowHomeApp.tsx`, `ShareCard.tsx`, `WorkspaceTab.tsx` and `WorkspaceTab.test.tsx`; 235 P0 (lazy Mermaid, cached editor assets, retain-off state restore, undo/redo persistence, ~5.5 MB less plain-note JS) matches `src/__tests__/editor/markdownEditorLazyMermaid.test.ts`, `src/__tests__/playwright/mermaid-lazy-csp.spec.ts`, `src/__tests__/e2e/41-performance-p0.spec.ts` and the measured eager total. **No false claims found; `CHANGELOG.md` unchanged.**
- The docs site knowledge page already has a Flow Sheets section (`docs/site/05.knowledge/01.knowledge-and-views.md`); unchanged. The merged `origin/develop` base adds the unrelated spec 221 Constellation Bloom changelog entry; `README.md` merged cleanly with the new Flow Sheets section intact.
- **README launch gap fixed**: added a concise Flow Sheets section (Open Flow Sheets, ephemeral over notes/frontmatter, Team/Mine/Needs my decision/Blocked/Due this week/Unassigned presets, identity, mapped-cell edit/undo/conflict/invalid revert, Title opens note, source of truth and no saved workbook, labelled snapshot export), linked the docs guide, added the Contents entry, a Feature overview row, and a Good to know clarification separating Flow Sheets from the Spreadsheet Editor. No new screenshots.

## Focused verification

| Check | Command | Result |
| --- | --- | --- |
| Sheet tests (pre-merge) | `npx jest src/__tests__/core/graph/sheetTypedProperties.test.ts src/__tests__/core/graph/sheetWrite.test.ts src/__tests__/shared/sheetModel.test.ts src/__tests__/editor/handlers/sheetHandler.test.ts src/__tests__/editor/handlers/settings/sheetIdentity.test.ts src/__tests__/webview/spreadsheet-panel/sheetModelBuilder.test.ts --runInBand` | **6 suites, 37 tests passed** (7.901 s) |
| Sheet tests + budgets (after merge `fa4bac0`) | Both commands above plus `src/__tests__/architecture/bundleBudgets.test.ts`, re-run together after the merge | **7 suites, 64 tests passed** (6.467 s) |
| Bundle budgets (pre-merge) | `npx jest src/__tests__/architecture/bundleBudgets.test.ts --runInBand` | **1 suite, 24 tests passed** (0.748 s) |
| Flow Sheets panel (pre-merge) | `npm run build:webview:debug` then `node scripts/build-playwright-harness.js` then `FLOW_PW_PORT=4411 npx playwright test src/__tests__/playwright/sheet-panel.spec.ts` | **12 tests passed** (18.5 s) |
| Flow Sheets panel (after merge `fa4bac0`) | Rebuilt the Playwright harness and re-ran `FLOW_PW_PORT=4411 npx playwright test src/__tests__/playwright/sheet-panel.spec.ts` | **12 tests passed** (18.1 s). Covers typed cells/CF, presets, identity, sort, Title open-note, read-only derived cells, overlay edit + invalid revert, conflict summary, undo/export, light/dark, accessibility/narrow layout, 10k rows. |
| Doc/spec lints | `npm run lint:docs`, `npm run lint:specs` | OK (368 files; 59 specs) |

No Sheets-caused failures; no unrelated failures in the focused run. Fresh-worktree prerequisite (run `build:webview:debug` before the Playwright harness build because `settingsPanel.generated.css` is generated) matches the existing feedback row `harness/state/feedback/2026-12-28-public-tree-cleanup.md`.

## Release build and budgets

`npm run package` (root `scripts/package.js`) built the release bundles, ran `scripts/verify-build.js` and packaged the candidate; `package.json` was restored to `2026.12.2701`. Re-run after the merge with `origin/develop` `fa4bac0`; budgets unchanged and every bundle still within budget.

| Bundle | Measured after merge (B) | Budget (B) | Result |
| --- | ---: | ---: | --- |
| `dist/sheet-panel.js` | 1,111,828 | 1,224,704 | within |
| `dist/sheet-panel.css` | 114,418 | 128,000 | within |
| `dist/extension.js` | 3,031,313 | 3,298,304 | within |
| `dist/webview.js` | 4,612,621 | 5,035,008 | within |
| Eager JS (`extension.js` + `webview.js`) | 7,643,934 | 7,700,000 P0 ratchet | within, headroom 56,066 B; P1 6,000,000 hard gate not activated |

Pre-merge measurements (from `5c697c8`): `extension.js` 3,031,014 B, `webview.js` 4,612,373 B, eager JS 7,643,387 B. The merged `fa4bac0` base adds the lazy Canvas2D graph engine chunk (`graph-engine.js`) and its refreshed graph budgets; eager JS increased by 547 B and remains within the ratchet.

`verify-build.js` passed every bundle and critical-feature/asset check; every bundle is within its byte budget.

## Candidate VSIX (unpublished)

| Property | Value |
| --- | --- |
| Version | `2026.12.2901` (build-only date stamp; repo `package.json` stays `2026.12.2701`) |
| File | `releases/gpt-ai-markdown-editor-2026.12.2901.vsix` (worktree, ignored artifact), rebuilt after integrating `origin/develop` `fa4bac0` |
| Size | **38,236,127 bytes** |
| SHA-256 | **`51a09f557187be76c304b3b6e62ef3e6c71b45542228ae48ec1b9e885b819fbc`** |
| Entries | **1,006**; uncompressed 120,233,202 B; compressed entries 38,011,099 B |
| Security/exclusion audit | 0 `.env` / `CREDENTIALS.env` entries; 0 `*.map` entries; 0 `.ts`/`.tsx`/test entries |
| Flow Sheets presence | `flow.openSheets` command present; `flow.sheet.identity` setting present; `extension/dist/sheet-panel.js` + `sheet-panel.css` present; packaged `changelog.md` has Flow Sheets; packaged `readme.md` has the new `## Flow Sheets` section |
| Retained copy | `Desktop\Flow-RC-LaneB-2026-12-29\gpt-ai-markdown-editor-2026.12.2901.vsix` (+ report) |
| Machine-readable evidence | `specs/231-sheet-first/evidence/rc-vsix-audit-2026-12-29.json` |

## Clean-profile smoke (installed VSIX, fresh profile)

Re-run on the rebuilt `fa4bac0` candidate (`51a09f55…19fbc`). VS Code 1.151.1 on Windows; installed the VSIX with the VS Code CLI into fresh `--extensions-dir` / `--user-data-dir` folders, launched the installed extension (no `extensionDevelopmentPath`), and used a neutral 4-note workspace (`Website Redesign`, `Q1 Roadmap`, `Team Handbook`, `Launch Checklist`) with settings `flow.sheet.identity: "Alex Rivera"`. Evidence: `specs/231-sheet-first/evidence/rc-smoke-2026-12-29.json`; temporary profiles were removed (`profileRemoved: true`).

| Check | Result |
| --- | --- |
| Install into fresh profile | Pass: `kamransethi.gpt-ai-markdown-editor-2026.12.2901`, version `2026.12.2901` |
| Activation log clean | Pass (`activationClean: true`; no failed activation / extension-host crash) |
| Markdown note opens in Flow | Pass |
| Open Flow Sheets | Pass: title **Flow Sheets**, `Ephemeral view` tag, shared Flow status bar, 6 presets, active **Team**, 4 rows |
| Presets | Pass: Team 4, Mine 1, Needs my decision 2, Blocked 1, Due this week 3, Unassigned 1 |
| Overlay edit | Pass: Launch Checklist `Status` Not started -> Done; summary "1 note changed, 1 cell updated, 0 invalid values reverted, 0 conflicts stopped, 0 errors."; frontmatter line `status: Done`; bytes changed |
| Undo byte-for-byte | Pass: notice "Undid the last sheet change."; bytes equal original (`bytesEqualOriginal: true`) |
| Invalid value revert | Pass: Priority `abc` -> "0 notes changed, 0 cells updated, 1 invalid value reverted, 0 conflicts stopped, 0 errors."; plain-word reason "Enter a number, for example 3."; bytes unchanged |
| Title opens note | Pass: clicking the Title cell opened `Launch Checklist.md` (active tab `Launch Checklist.md`) |
| No saved workbook | Pass: workspace contains only the four `.md` notes; no `.xlsx`/`.csv`/`.tsv` created |

## Perf 235 P1 plan note

Added `specs/235-performance-lazy-loading/p1-plan.md` with the safe order (T016 hard-gate flip only after measurements clear 6,000,000 B; T015 webview lazy features; T013 host side bundles; T014 deferred indexing last), risks and per-step gates. No T013/T014/T015 implementation. T016 infrastructure is already landed in P0/spec 239 (`EAGER_JS_BUDGET`, `EAGER_JS_P1_HARD_BUDGET`, verify-build sum gate and `bundleBudgets.test.ts` coverage); `tasks.md` T016 is now checked with that note.

## Gate

- Documentation-tier gate passed against the real base `origin/develop` `fa4bac0` (same gate queue and stamp, `base: "origin/develop"`): `lint:docs`, `lint:specs`, `lint:acceptance`, `lint:evals`, `lint:adr-catalog` and `test:harness` (109.6 s), HEAD stamped.
- The default `npm run gate` resolves `develop...HEAD` against the main checkout's local `develop` ref, which is still `5c697c8` and must not be touched during Lane B. It therefore ran the full tier: `build:debug` and `lint:all` passed, but the full Jest run hit the pre-existing timing flake in `src/__tests__/features/featureTour.test.ts` 40 ms timeout cases on two runs (fetch called once instead of twice under full-suite load); the file passes in isolation (20/20, 0.87 s) and is unrelated to this docs/Specs-only branch. The accurate docs-tier gate above is the required gate for the changed paths.

## Finish steps awaiting the token

1. Wait for the Machine Sync finish token and for the coordinator to clear/finish the main checkout's staged Phase 0 work; do not finish while the main checkout is dirty/staged.
2. From this worktree run `npm run feature:finish` (it re-runs the gate on the clean HEAD if unstamped, merges `lane-b-sheets-rc-hardening` into `develop`, records the cost row, tests `develop`, pushes `develop`, and removes the worktree/branch). The branch is already committed and pushed and is 0 commits ahead of its remote after that push.
3. Keep the candidate VSIX unpublished; publishing needs a separate explicit owner decision. No version bump is committed (the `2026.12.2901` stamp exists only in the packaged VSIX).

## Residuals and risks

- Build-only candidate version `2026.12.2901`; `package.json` remains `2026.12.2701`. The pre-existing stale local `releases/` artifacts in the main checkout were not touched. The rebuilt candidate includes the integrated `origin/develop` `fa4bac0` Constellation Bloom changes; eager JS headroom is 56,066 B before the 6,000,000 B P1 hard gate.
- The README/docs change is repository-only: the live docs site, Marketplace and Open VSX listings were not deployed or changed. No benchmark rerun was needed for P0; P1 remains planned.
- Clean-profile smoke was real VS Code 1.151.1 on Windows only (no macOS/Linux smoke); the scratch smoke driver was not committed (spec 239 precedent), only its sanitized JSON evidence is committed.
- No source/test changes were needed for Sheets; the focused tests and release build passed as-is.
