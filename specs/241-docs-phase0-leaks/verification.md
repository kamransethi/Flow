# Verification — docs-phase0-leaks

Date: 2026-12-28 (ET)
Branch/worktree: `docs-phase0-leaks` (`.opencode/worktrees/docs-phase0-leaks`, base `develop` `26a9818`)
Owner approval: Kamran approved Phase 0 on 2026-12-28 ("Do Phase 0").

## Fact-check

- Old display name occurrences found with `rg --hidden` under `docs/site`: get-started title/H1/Marketplace body, releases frontmatter description, docs-home H1, homepage install tab title/note, install-script note and homepage JSON-LD `name`. Historical `CHANGELOG.md`/release-note old-name references were deliberately left unchanged.
- Counts verified against `package.json` v2026.12.2701: 109 `contributes.commands`, 12 `contributes.customEditors`, 19 `contributes.languageModelTools`. The draft's 108 commands was stale and updated to 109.
- CLI/MCP: `CHANGELOG.md` v2026.12.2701 records automatic `flow` CLI PATH install, `flow --version`, write-command flags and `flow mcp`; one accurate sentence with the `/docs/ai/cli` link was added.
- Save fidelity and AI-off-by-default: ADR 0005 and the existing README/writing docs confirm only edited blocks are rewritten and untouched lists, fences, reference links, HTML and line endings are preserved; AI defaults to `disabled` per `flow.aiConnection`/ADR 0016 and docs. Wording kept truthful; Word/PowerPoint remain read-only viewers.
- Flow Sheets deliberately not mentioned in the guide; no employer-name, user-count or superlative claims; Cursor/Windsurf mention softened to "editors that use Open VSX"; no hero media added (optional in brief).
- Draft HTML comment header and entire "Editorial appendix" removed; wrote-on date updated to 2026-12-28; absolute internal guide links converted to relative site paths.

## Item B — graph.gif

| Metric | Before | After |
| --- | --- | --- |
| Bytes | 3,409,220 | 1,358,020 |
| Dimensions | 1000 x 564 | 800 x 451 |
| Frames | 119 (10 fps, 11.9 s) | 95 (~8 fps, 11.88 s) |
| Format | animated GIF, loop | animated GIF, loop |

ffmpeg command: palettegen `max_colors=32:stats_mode=diff`, paletteuse `dither=bayer:bayer_scale=5:diff_mode=rectangle`, `fps=8,scale=800:-1:flags=lanczos`, `-loop 0`. Size reduction is 2,051,200 bytes (60.17%), under the 1.5 MB target. Sampled frame at 3 s compared with the original for legibility.

## Pre-gate checks

| Check | Result |
| --- | --- |
| `npm run docs:build` | Pass: VitePress build complete in 8.95 s |
| `node specs/241-docs-phase0-leaks/verify-built-site.cjs` | Pass: ALL PASS (18 sitemap URLs, 18 built pages); every built page has exactly one exact GSC meta and one GoatCounter count script; guide title/H1/description/canonical/4 install event attributes/8 internal links/no banned strings; get-started new title/H1/no old name/unchanged routes and commands; homepage 5 install events and JSON-LD `Flow Studio`; knowledge page links guide; releases/docs-home checks |
| `npm run acceptance:verify -- specs/224-docs-hero-alive-lines/acceptance/docs-hero-alive-lines.md` | Pass: 4 rows verified; refreshed `FlowHome.vue` production-surface hash in evidence JSON, screenshots unchanged |
| `ffprobe media/readme/graph.gif` | Pass: 800x451, 95 frames, 25/3 avg fps; 1,358,020 bytes |

## Gate, finish and deploy evidence

- Gate tier: **full** (`docs/site/**`, `media/readme/graph.gif`, `specs/**`); queue acquired after 0.0 s on final HEAD `32adf91`: `build:debug` 70.4 s, `lint:all` 60.7 s, `test` 175.7 s, `test:playwright:smoke` 198.8 s, `test:e2e:smoke` 308.8 s — all passed, HEAD stamped. Earlier gate runs failed on unrelated `featureTour.test.ts` timing flake under load (5/5 passed in isolation; no source touched); the third run passed all levels.
- Finish: `npm run feature:finish -- --spec specs/241-docs-phase0-leaks` reused the gate stamp, merged `docs-phase0-leaks` into `develop` fast-forward and recorded the cost row in `specs/241-docs-phase0-leaks/cost.md`; the HTTPS push hit a `401` credential error, so recovery used `git push git@github.com:kamransethi/Flow.git develop:develop` after verifying SSH auth. `develop` is 0 ahead / 0 behind `origin/develop` at `5c697c8`; local branches `listing-fix-227` and `lockfile-ci-fix` were preserved.
- Docs deploy: `gh workflow run release-docs.yml --ref develop` → run `52450647608` (`https://github.com/kamransethi/Flow/actions/runs/52450647608`), conclusion `success`, head `5c697c8b8177233869fa0b47d4b113344f5938d8`, job 1m22s; `gh-pages` updated to `17cc041` and GitHub Pages build reached `built` at `2026-12-29T04:43:43Z`.

## Live verification (post-deploy)

| Check | Result |
| --- | --- |
| `https://kamransethi.github.io/Flow/docs/guides/obsidian-alternative-vs-code` | 200; title `Obsidian Alternative in VS Code: Flow vs Obsidian (Honest Comparison) \| Flow`; H1 `Obsidian Alternative in VS Code: Flow vs Obsidian`; 1 GSC meta, 1 GoatCounter count script, 4 install-click attributes |
| `https://kamransethi.github.io/Flow/docs/start/get-started` | 200; title and H1 `Install Flow Studio: Visual Markdown Editor for VS Code`; 1 GSC meta, 1 GoatCounter count script |
| `https://kamransethi.github.io/Flow/sitemap.xml` | 200; 18 `<loc>` URLs including the guide URL |
| `https://kamransethi.github.io/Flow/` | 200; 1 GSC meta, 1 GoatCounter count script, 5 install-click attributes |
| `https://kamransethi.github.io/Flow/docs/knowledge/knowledge-and-views` | 200; links to the guide (sidebar + body) |
| `https://raw.githubusercontent.com/kamransethi/Flow/develop/media/readme/graph.gif` | 200; 1,358,020 bytes (matches compressed file) |
| Marketplace listing HTML | 200; still contains `<img src="...raw.githubusercontent.com/kamransethi/Flow/develop/media/readme/graph.gif">` (1 ref, 1 img tag) |
| Open VSX readme | 200; still references the same `develop` raw `graph.gif` URL; version `2026.12.2701`, display name `Flow Studio - Visual Markdown, Diagrams and Knowledge Management` |

Residuals: no extension publish, version bump or GitHub Release; Marketplace/Open VSX listings still show the `2026.12.2701` listing copy (README image heals from `develop` without republishing); the guide date-stamp is set for a future monthly recheck; owner-side Search Console/GoatCounter actions unchanged. `CREDENTIALS.env` was never read; model/spending unchanged.
