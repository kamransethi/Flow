# Project state

Rolling handoff for the next session (ADR 0019). Read it first; `node harness/bin/session-start.js` prints it with the recent handoffs and the branch notes. Keep it under 40 lines. Edit it on `develop` only; per-session detail goes in `harness/state/handoffs/` (one file per session) and branch notes in `harness/state/branches/<branch>.md`.

## Now

- Published Flow v2026.12.2301 as `kamransethi.gpt-ai-markdown-editor` (display name **Flow Markdown Editor**) to the VS Code Marketplace and Open VSX (both live and reporting v2026.12.2301). Tag v2026.12.2301 and develop are pushed (`705ecf7`). GitHub Release and docs site were intentionally skipped (`--no-github-release`); site still needs work.
- Release includes Flow Home behind `flow.home.enabled` (off), built-in GitHub auto-update behind `flow.autoUpdate.enabled` (off), release defaults fixed, graph startup animation, release-blocker fixes, publisher/remote `kamransethi` / `kamransethi/Flow`; see `harness/state/handoffs/2026-12-23-release-publish.md`.
- Per-session detail: one file per session under `harness/state/handoffs/` (the recent three print in `session:start`). Add a handoff fragment on your branch before finishing; never edit an earlier fragment. The dated entries moved there on 2026-12-22 (spec 209).

## Decisions

- Windows Playwright smoke needed `FLOW_PW_PORT=4399` twice on 2026-12-21 (spec 185 precedent): the default `localhost:4321` serve refused connections and ~40 tests failed on `ERR_CONNECTION_REFUSED` while all logic passed on the retry. Retry that port whenever the smoke level fails with connection-refused.
- Merged `spec-202-p5-visibility` worktree stays registered until its open terminal releases cwd; close it then run `npm run session:start` or `node harness/bin/clean-worktrees.js --apply` from develop.
- Owner (2026-12-21): the factory stays on local runners, no CI; doc-only changes gate on the documentation tier and feature cost/acceptance evidence live in the owning spec folder (spec 193, ADRs 0029/0030).

## Next

- Owner: run spec 202 Phase 6 verification (`npm run wave:next` starts `spec-202-p6-verification`: T014–T016 E2E/Playwright/flow-review + gate).
- Owner: graduate the remaining audit findings (`specs/199-harness-session-audit/audit.md`) — `lint:docs` marker-placement ergonomics, `acceptance:verify` rerun budget, and the 7 pre-existing full-Playwright failures.
- Owner: finish the docs site work and GitHub Pages setup for `kamransethi/Flow` before the next release (this release skipped GitHub Release/site deploy).
- Draft CHANGELOG `[Unreleased]` before the next release.
- Owner: run the planned UX assessment to disposition the open visual-uplift acceptance rows (337 items; they moved unchanged with their specs under spec 193).

## Blockers

- None for the v2026.12.2301 VSIX publish. Note: tag v2026.12.2301 points to the initial release commit (`4ef61ae`) before the listing identity/display-name/icon fixes (`54d6f4f`, `c3ba64a`, `67b42e1`); next release should start cleanly from current develop.

## Open questions

- None.
