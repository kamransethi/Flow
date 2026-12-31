# Plan: left-panel-cockpit (spec 267)

## Scope

Slice 1 only: remove leftovers, tier-1 Inbox, status Pipeline, filtered Docs mini sheet with pill writeback, zero/partial frontmatter states, responsive visual evidence, hidden badge matrix, keyboard/ARIA, migration table, docs same slice, dogfood tracker.

## Architecture

- **Shared contract** (`src/shared/payloads/homePayloads.ts`): add `HomePipeline`, `HomeDocRow`, `HomePipelineStatus`, `HomeInboxItem` (reuse `HomeAttentionItem` shape), status write/undo message types and payloads; add section ids `inbox`, `pipeline`, `docs`, keep legacy migration aliases. No new settings.
- **Pure models**: new `homePipelineModel.ts` owns fixed `status` property discovery, known/hash tones and zero/partial state; `homeLeftPanelModel.ts` owns Inbox tier 1, badge and snapshot assembly; no share changes beyond compatible fields.
- **Sources**: `homeSources.ts` lists indexed docs via `getAllDocumentsWithMeta`, reads each Markdown file's frontmatter directly (`extractFrontmatter`/`parseFrontmatter`) for `status`, `owner` and `hasFrontmatter` (independent of whether the KG properties table is refreshed), scans review comments with `listReviewComments` (mtime+size cache), and counts broken links from Link Health; `readHomeBadge` computes tier-1 Inbox count only. Host stays compatible with the separate `home-share-flag` branch (no clobber of its Share source changes).
- **Writeback**: controller handles `homeSetStatus` (validated `notePath`/`value`/`expectedMtime`, `writeSheetProperty`, re-index, snapshot refresh, result message) and `homeUndoStatus` (`restoreSheetBytes`, conflict-safe); Undo batch stored in host controller.
- **Webview**: `LeftPanel.tsx` renders header (unchanged), Share (unchanged component), Inbox (tier 1), Pipeline (filters), Docs (table + status menu + Open full sheet), Continue, This note; delete GetStarted/Create/Health components and overflow entry; token-only CSS with container query at 320px.
- **Docs**: update ADR 0017 and docs site knowledge page; spec files + tracker.

## Test layer

- Jest unit: pipeline tone/discovery/states, Inbox tier-1 & badge, snapshot wiring, state migration, status writeback on real temp vault with `writeSheetProperty`, controller status/undo/conflict messages, provider hidden-refresh matrix.
- Jest jsdom: FlowHomeApp rendering, filtering, pill menu, ARIA, removed sections.
- Playwright: functional home-panel spec (order, cap 8, Owner responsive, filters, pill edit/conflict/undo messages, keyboard/ARIA), visual @visual 240/320/480 light/dark for default and zero-frontmatter fixtures (screenshots regenerated and manually viewed).
- E2E: `36-flow-home.spec.ts` journey pipeline filter -> pill edit -> frontmatter on disk -> undo/conflict, tier-1 fix -> badge clears; hidden CPU measurement.

## Risks

- Integration overlap with `home-share-flag` on home host sources: resolve on fresh develop preserving both.
- Visual baselines change intentionally: regenerate and inspect.
- Comment scanning reads markdown files; bound to indexed docs and skip binary/non-md.
