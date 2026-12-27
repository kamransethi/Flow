# Project state

Rolling handoff for the next session (ADR 0019). Read it first; `node harness/bin/session-start.js` prints it with the recent handoffs and the branch notes. Keep it under 40 lines. Edit it on `develop` only; per-session detail goes in `harness/state/handoffs/` (one file per session) and branch notes in `harness/state/branches/<branch>.md`.

## Now

- Published Flow v2026.12.2401 as `kamransethi.gpt-ai-markdown-editor` (display name **Flow Markdown Editor**) to the VS Code Marketplace and Open VSX; both listings report v2026.12.2401 and serve the corrected `develop`-based README screenshots. Tag v2026.12.2401 points at `14d7503`; develop is pushed. GitHub Release v2026.12.2401 is published with the primary VSIX attached, and the docs site is live at https://kamransethi.github.io/Flow/ deployed from `gh-pages` by `release-docs.yml` (verified `latest.vsix` downloads; Pages serves `gh-pages`).
- Release includes AGPL-3.0 license/README rewrite, README media links fixed to the `develop` branch for both listings, refined release preflight/retrospective/skill, bundle-budget refresh and feature-tour E2E hardening; see `harness/state/handoffs/2026-12-24-release-v2026.12.2401.md`. Every release now always creates the GitHub Release and deploys the docs site (no `--no-github-release` skip); `release-docs.yml` uses Node 24, non-strict install and sets git identity, and release preflight checks GitHub Pages serves `gh-pages`.
- Docs site rewritten for an open-source audience (spec 216, `7d8dc83` + cost `0b527c2`), switched to the dark Cupertino/Apple theme (spec 218, `e8bacb9` + merge `4c36311`), and copy cleaned with `stop-slop` (spec 219, `4b5a72c`): all gate green and pushed to `origin/develop`; site deployed at https://kamransethi.github.io/Flow/.
- README refreshed with stop-slop copy, a linked feature overview, docs-site and GitHub Discussions links; package homepage + GitHub repo homepage/topics now point at the docs site; GitHub Discussions Announcement #1 posted. About dialog now hides the GitHub update check unless `flow.autoUpdate.enabled` is on, shows AGPL-3.0 and links Features/AI help to current docs pages. Marketplace/Open VSX listings need the next VSIX release to pick up the README/homepage. Spec 230 (2026-12-26, `5d6b490` + evidence `5944d23`): README leads with the website CTA (`?ref=readme`) and Install links beside it, repeats website CTAs, and links the new `/docs/ai/cli` guide; docs site deployed (run `52043481166`, Pages `29c23b5`) and live-verified. GitHub README/docs are live now; Marketplace/Open VSX show them after the next release (no publish). See `harness/state/handoffs/2026-12-26-website-cli-docs.md`.
- Spec 227 listing update implemented and merged (`381a977`, `3eeaefc`, cost `d6a65b3`; pushed `origin/develop` 0/0): version `2026.12.2701`, display name **Flow Studio - Visual Markdown, Diagrams and Knowledge Management**, Icon C, 30 keywords, categories, banner, qna, Free pricing, README support/2-minute try, upstream MIT notice; VSIX `releases/v2026.12.2701/gpt-ai-markdown-editor-2026.12.2701.vsix` built and clean-profile smoke passed (`flow --version` `flow 2026.12.2701 (build 381a977)`, MCP 23 tools); full `gate:release` green (lint/build/Jest 852 suites/Playwright 671/E2E 81). **NOT published** — awaits Kamran approval; see `specs/227-tier1-listing-fix/publish-readiness.md`. Preview copies: `C:\Users\DK\your_files\spec227-listing-preview\`.

## Decisions

- Windows Playwright smoke needed `FLOW_PW_PORT=4399` twice on 2026-12-21 (spec 185 precedent): the default `localhost:4321` serve refused connections and ~40 tests failed on `ERR_CONNECTION_REFUSED` while all logic passed on the retry. Retry that port whenever the smoke level fails with connection-refused.
- Merged `spec-202-p5-visibility` worktree stays registered until its open terminal releases cwd; close it then run `npm run session:start` or `node harness/bin/clean-worktrees.js --apply` from develop.
- Owner (2026-12-21): the factory stays on local runners, no CI; doc-only changes gate on the documentation tier and feature cost/acceptance evidence live in the owning spec folder (spec 193, ADRs 0029/0030).

## Next

- Owner: run spec 202 Phase 6 verification (`npm run wave:next` starts `spec-202-p6-verification`: T014–T016 E2E/Playwright/flow-review + gate).
- Owner: graduate the remaining audit findings (`specs/199-harness-session-audit/audit.md`) — `lint:docs` marker-placement ergonomics, `acceptance:verify` rerun budget, and the 7 pre-existing full-Playwright failures.
- Owner: approve publishing **v2026.12.2701** to VS Code Marketplace + Open VSX (exact commands/rollback in `specs/227-tier1-listing-fix/publish-readiness.md`); then live-verify both listings and tag `v2026.12.2701`/GitHub Release/docs deploy.
- Continue CHANGELOG `[Unreleased]` before the next release (docs-site rewrite entry added in spec 216).
- Owner: run the planned UX assessment to disposition the open visual-uplift acceptance rows (337 items; they moved unchanged with their specs under spec 193).

## Blockers

- v2026.12.2701 is packaged/gated but **not published**; publish waits on Kamran's explicit approval (T010). Existing v2026.12.2401 listings remain live and validated.

## Open questions

- None.
