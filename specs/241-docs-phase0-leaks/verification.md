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

Pending.
