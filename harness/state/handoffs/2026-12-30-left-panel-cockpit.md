# 2026-12-30 — left-panel-cockpit (spec 267)

Implemented Flow Home stewardship cockpit slice 1 on branch `left-panel-cockpit` from fresh `origin/develop` `15e721d`: removed Get started/Create/Workspace health leftovers, added tier-1 Inbox (unresolved comments + broken links, badge counts tier-1 only and clears at zero), fixed-`status` Pipeline (discovered values, known + hash-fallback tones, no pipeline settings), filtered Docs mini sheet (cap 8, Title/Status, Owner >=320px, no date, status pill writeback via `writeSheetProperty` with Sheets conflict message + undo, Open full sheet), zero/partial frontmatter states, keyboard/ARIA, migration table, hidden-refresh badge-only matrix, docs/ADR/walkthrough/CHANGELOG updates and dated dogfood tracker. The Pepper spec `SPEC-COCKPIT-V3-LEAN-2026-12-30.md` was not accessible on this MacBook; slice 1 was reconstructed from the owner brief and recorded in `specs/267-left-panel-cockpit/spec.md` (D11).

## Scope and decisions

- Share components (`ShareCard.tsx`, share model) untouched; coordination note: separate unmerged branch `home-share-flag` (spec 266) still edits `homeSources.ts`/`homeSnapshot.ts`/`flowHome.ts`. When merging it later, keep its `shareEnabled`/`homeShareEnabled` gates and this branch's tier-1 `readHomeBadge` (which supersedes its share-aware badge read).
- Pipeline reads Markdown frontmatter directly (`extractFrontmatter`/`parseFrontmatter`), not the KG properties table, so indexer-off/startup states work; comments cached by mtime+size for hidden badge refresh.
- Status write/undo messages carry `workspacePath`, validated against the last snapshot workspace and open folders; paths normalised; two-step undo updates earlier entries' mtimes.
- Migration table: sections `attention`→inbox, `get-started`→inbox, `create`→docs, `health`→inbox; legacy tabs `note`→note, `workspace`→share, `skills`→docs, `setup`→inbox; focus aliases graph/linkHealth/plugins/getStarted→inbox, writing→note, integrations→share.
- No map, no tier 2, no LIVE, no create/skills/preset chips, no pipeline settings.
- Dogfood/kill check: `harness/state/dogfood-tracker.md` dated 2026-12-30, check 2027-01-13 (panel open >=4/7 days and >=3 Inbox actions else delete panel).

## Evidence and checks

- Visual evidence viewed under `specs/267-left-panel-cockpit/evidence/`: default and zero-frontmatter fixtures at 240/320/480 light/dark (platform moved row labels to No frontmatter vs No status), plus `e2e-real-vault.png`. Hidden refresh CPU measured ~1.4 ms average per `readHomeBadge` call on 500 docs (`hidden-refresh-cpu.md`).
- Playwright `home-panel.spec.ts` 13 pass; visual 12 baselines refreshed; E2E `36-flow-home.spec.ts` 2 pass including pipeline filter -> pill edit -> frontmatter on disk -> undo/conflict -> tier-1 fix -> badge clears; E2E 42 walkthrough pass and recaptured; acceptance 237/238 re-verified after the final surface/formatting changes.
- flow-review fresh subagent `ses_d36871a5dffeZaQ5gYtXwQcKls`: round 1 high (properties table staleness) + mediums fixed in `2d1bfd1`; round 2 CLEAR; `review.md` retained. Low notes: docs copy fixed; per-refresh frontmatter parse remains a slice-1 limit.
- `lint:all` green; full `npm run gate` on the merged fresh-develop tree and serial finish recorded in the finish report / `cost.md`.

## Residuals

- Merge-time integration with unmerged `home-share-flag` remains as noted above.
- No publish/release/version bump; no CREDENTIALS.env or env files read.
