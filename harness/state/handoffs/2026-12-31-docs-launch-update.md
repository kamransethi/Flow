# 2026-12-31 - docs-launch-update

## Summary

Overnight docs update for the launch prep: started from the `docs-launch-audit` branch (`baa48320`, includes `ca76c0eb`) and extended user docs, website docs and the marketplace README with features landed since `v2026.12.2701`. No deploy, publish, release build or version bump; no credential or env reads. Spec: `specs/273-docs-launch-update/`.

## Coordination

- `docs-launch-audit` commits (`ca76c0eb`, `baa48320`) are ancestors of this branch; its Flow Home row, roadmap links, hidden-flag settings rows, tour README copy and 4 screenshots are preserved untouched.
- No duplicate edits: this branch only adds missing facts and neutral media on top.

## Pages and files changed

- `README.md`: review comments, Restore this past version, Draw.io fences, neutral Office media, 2D Constellation Bloom, Flow Sheets screenshot, `flow doctor`.
- `docs/site/01.start/01.get-started.md`: tour README auto-open, `flow doctor`.
- `docs/site/01.start/02.feature-tour.md`: neutral Things-to-try wording.
- `docs/site/02.writing/01.writing.md`: History restore section.
- `docs/site/03.diagrams/01.diagrams.md`: insert commands, Draw.io fences, Mermaid runtime, `flow doctor`.
- `docs/site/03.diagrams/02.office-files.md`: Flow Sheets distinction; removed non-neutral spreadsheet screenshot reference.
- `docs/site/04.ai/02.agent-tools-and-cli.md`: MCP/LM tool hints metadata.
- `docs/site/04.ai/03.cli.md`: current-release `flow doctor` wording, MCP annotations.
- `docs/site/04.ai/04.diagram-tools.md`: current-release doctor wording, Draw.io fences.
- `docs/site/05.knowledge/01.knowledge-and-views.md`: Constellation Bloom/Refresh/Reduced motion, build-output exclusion, Flow Sheets image, ten presets and font list.
- `docs/site/06.integrations/01.git-and-export.md`: Restore this version.
- `docs/site/07.reference/01.settings-and-privacy.md`: font, margin, sheet identity and home theme rows.
- `docs/site/08.guides/01.obsidian-alternative-vs-code.md`: Flow Home/Sheets, eight diagram formats, rechecked date.
- `docs/site/.vitepress/theme/FlowHome.vue`: office card now uses neutral Word + spreadsheet images; removed `office.mp4`/`office-poster.webp`; refreshed spec 224 production-surface hash (hero screenshots unchanged).
- `media/walkthrough/toolbar.md`, `media/walkthrough/graph.md`: current diagram formats and graph views.
- `CHANGELOG.md`: Restore/Share recovery and diagram insert entries.
- `ROADMAP.md`: fonts/themes documentation debt marked documented 2026-12-31.
- Added `docs/site/shots/flow-sheets.png` and `media/readme/flow-sheets.png` from neutral Flow Sheets evidence; removed `docs/site/shots/office-spreadsheet.webp` and `media/readme/office-excel.png`.

## Gaps and residuals

- Old feature-tour content is still non-neutral in source/capture: `media/readme/office.gif` (kept only because `harness/tests/releaseChecks.test.ts` names it as a sample), `scripts/docs-screenshots/capture.js` + E2E tour paths still open `04_grow_evaluation_framework.xlsx` / `01_quarterly_business_review.html`, and the public feature-tour repo needs neutral fixtures before recapturing media. Old files remain in Git history.
- Landing feature cards still do not advertise Flow Home, Flow Sheets or `flow doctor` (docs pages/README do).
- FlowIntel capability registry is missing a DOCX/Word export entry; that registry lives in the private ops repo, not edited here.
- No recapture of writing/diagrams/office screenshots or videos beyond the office landing replacement.
- No deploy/publish; docs site deploy workflow is release-triggered. Nothing pushed to `develop`.
