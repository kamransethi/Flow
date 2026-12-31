# Project state

Rolling handoff for the next session (ADR 0019). Read it first; `node harness/bin/session-start.js` prints it with the recent handoffs and the branch notes. Keep it under 40 lines. Edit it on `develop` only; per-session detail goes in `harness/state/handoffs/` (one file per session) and branch notes in `harness/state/branches/<branch>.md`.

## Now

- **v2026.12.3101 released 2026-12-31** (tag `v2026.12.3101` at `f0226730`, gate `cd6f38c5`): GitHub Release + VSIX asset published, docs deploy `53047321133` green and live `/Flow/downloads/latest.vsix` matches (`5384424a...d4819`); VS Code Marketplace publish succeeded (listing pending validation at last check); **Open VSX publish blocked: Eclipse publisher agreement must be signed** - listing still 2026.12.2701. Handoff `2026-12-31-release-v2026.12.3101.md`.
- **Phase 0 docs leaks done 2026-12-28** (`specs/241-docs-phase0-leaks`, `32adf91` / cost `5c697c8`): get-started + old display-name copy retitled to Flow Studio, `media/readme/graph.gif` compressed 3,409,220 -> 1,358,020 bytes (800x451, 95 frames), Obsidian-alternative guide published at `/Flow/docs/guides/obsidian-alternative-vs-code` (sitemap 17 -> 18); full gate green, merged/pushed `develop` `5c697c8` (0/0), `release-docs` run `52450647608` succeeded and live checks passed; Marketplace/Open VSX still reference the `develop` raw GIF (no publish).
- **Lockfile npm ci fix merged 2026-12-28** (`specs/240-lockfile-ci-fix`, `f502c01` / cost `cb83fd8`): npm 10 lockfile entries restored (`@emnapi` 1.11.3 / nested 1.11.1, React 18 peers under `@docsearch/js`), `package.json` unchanged, Windows clean `npm ci` and full gate green; NAS/MacBook lanes pending Linux/macOS `npm ci` re-verification.
- **Walkthrough rewrite + changelog/VSIX audit done 2026-12-28** (specs 238/239, `1665172` / `e1a1724`, costs `309b683` / `8a2aecd`): four `media/walkthrough/*.md` rewritten product-owner-first with VS Code screenshots + `42-get-started-walkthrough` E2E; `[Unreleased]` completed (Flow Sheets, Flow Home v0, 235 P0, walkthrough); published v2026.12.2701 copies all `fd9cc0…bf68` still embed stale billing-term changelog; candidate **2026.12.2801** at `releases/v2026.12.2801/` (`38,226,328` B, SHA-256 `8f0e841b…69d15`) has fixed changelog, clean audit and passing clean-profile smokes (2701 + candidate incl. Sheets/Home v0); release-build eager-JS overrun fixed via esbuild `charset: 'utf8'` (7,643,387 <= 7,700,000); decision packet `specs/239-changelog-vsix-audit/decision-packet.md` awaits A/B/C choice.
- **Published Flow Studio v2026.12.2701** as `kamransethi.gpt-ai-markdown-editor` to the VS Code Marketplace and Open VSX after Kamran's approval (2026-12-27 14:14 EST); live-verified both listings (display name **Flow Studio - Visual Markdown, Diagrams and Knowledge Management**, Icon C, homepage website, 30 keywords, categories, banner `#161617`, qna, Free, README support/2-minute/CLI/MCP, 11 media URLs 200). Tag `v2026.12.2701` at `a02a066` (rewritten 2026-12-28; pre-rewrite `853fdfa` is backup/historical only); Marketplace validated at `19:42:47Z`, Open VSX live at `19:24:33Z`; GitHub Release published with matching VSIX; docs workflow `52159382470` succeeded (`gh-pages` `702e562`, live `latest.vsix` hash `fd9cc0…bf68` matches). VSIX retained at `releases/v2026.12.2701/gpt-ai-markdown-editor-2026.12.2701.vsix`; evidence in `specs/227-tier1-listing-fix/publish-readiness.md`.
- Previous v2026.12.2401 remains live as rollback baseline (tag `v2026.12.2401` at `397044b`, local VSIX retained). Docs site at https://kamransethi.github.io/Flow/ serves the new `latest.vsix`; README website CTA with `?ref=readme` and `/docs/ai/cli` guide remain live. Spec 227 implementation commits `09c911e`/`6d1ea6f`, cost `41929e4`; full `gate:release` green before publish (Jest 852 suites, Playwright 671, E2E 81).
- Prior work retained: docs site dark theme/copy cleanup (specs 218/219/230; handoff `2026-12-26-website-cli-docs.md`), flow-release skill/preflight hardening, and AGPL-3.0 licence/README rewrite (spec 2401). Public tree cleanup + authorised history rewrite complete 2026-12-28 (spec 236; `develop` `09a705d`, mapping/residuals in its `history-rewrite.md`; release binaries/cache residuals noted; old-sha historical records stay as history).

## Decisions

- Windows Playwright smoke needed `FLOW_PW_PORT=4399` twice on 2026-12-21 (spec 185 precedent): the default `localhost:4321` serve refused connections and ~40 tests failed on `ERR_CONNECTION_REFUSED` while all logic passed on the retry. Retry that port whenever the smoke level fails with connection-refused.
- Merged `spec-202-p5-visibility` worktree stays registered until its open terminal releases cwd; close it then run `npm run session:start` or `node harness/bin/clean-worktrees.js --apply` from develop.
- Owner (2026-12-21): the factory stays on local runners, no CI; doc-only changes gate on the documentation tier and feature cost/acceptance evidence live in the owning spec folder (spec 193, ADRs 0029/0030).

## Next

- Owner: run spec 202 Phase 6 verification (`npm run wave:next` starts `spec-202-p6-verification`: T014–T016 E2E/Playwright/flow-review + gate).
- Owner: graduate the remaining audit findings (`specs/199-harness-session-audit/audit.md`) — `lint:docs` marker-placement ergonomics, `acceptance:verify` rerun budget, and the 7 pre-existing full-Playwright failures.
- Owner: decide changelog/VSIX packet `specs/239-changelog-vsix-audit/decision-packet.md` (A publish 2026.12.2801 at R1 gate or now / B replace downloads only / C wait); no publish without exact approval. Delete stale local `releases/gpt-ai-markdown-editor-2026.12.2801.vsix` before cutting 2801 so the version picker does not move to 2802.
- Owner: approve `specs/232-mcp-tool-hints` plan (D1 `attach_vault` idempotent=false recommended; D2 catalog-side hints only; D3 shared constants + parity test); implementation, publish, M8ven GitHub App and badge are not approved yet.
- Owner: approve `specs/233-vega-lite` plan (D1 `vega-lite` + `vegalite`/`vl` aliases; D2 JSONC; D3 Flow theme wins safety keys, palette overridable; D4 remote data blocked in MVP); spike evidence in the spec folder; no implementation, publish or M8ven work yet.
- Spec 235: Phase 1 P0 implemented/pushed 2026-12-28; Phase 2 P1 and Phase 3 P2 remain planned/unchecked (`specs/235-performance-lazy-loading/tasks.md`).
- Coordinator: Phase 0 and spec 221 coordination holds may lift after spec 236 completion; v0 panel brief 2 proceeds after (relay).
- Owner: run the planned UX assessment to disposition the open visual-uplift acceptance rows (337 items; they moved unchanged with their specs under spec 193).

## Blockers

- v2026.12.3101 Open VSX publish: owner must sign the Eclipse/Open VSX publisher agreement, then rerun `npx ovsx publish --packagePath "releases/v2026.12.3101/gpt-ai-markdown-editor-2026.12.3101.vsix" --skip-duplicate` with `OVSX_PAT` loaded from `CREDENTIALS.env` key `OPEN_VSX_PAT`. Marketplace 2026.12.3101 is pending validation.

## Open questions

- None.
