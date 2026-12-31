# Feature Specification: docs-launch-update

**Spec**: `273-docs-launch-update`
**Mockup**: `(manual)`
**Created**: 2026-12-31
**Status**: Implemented (2026-12-31)
**Workflow**: spec-kit
**Surfaces**: README.md, docs/site pages, media/walkthrough, CHANGELOG.md, ROADMAP.md
**Default state**: Docs match shipped defaults: Page view on, Flow Home always available, Share and the skills marketplace off behind opt-in flags, AI off by default. No product behaviour changes.
**Visual evidence**: none (no UI, docs-only change; reused Flow Sheets screenshot is `docs/site/shots/flow-sheets.png`)
**Distinct from**: `specs/272-docs-launch-audit` by completing feature coverage since v2026.12.2701 beyond its audit fixes: graph engine, Flow Home/Sheets facts, Restore a past version, CLI/doctor and tool hints, fonts/themes, and neutral examples. It builds on that branch instead of duplicating its edits.
**Owner decision**: Launch held; no deploy or publish tonight. Hidden default-off Share and skills marketplace flags are documented as opt-in only.
**Hand-test**: No product flag changed; existing opt-in flags `flow.home.share.enabled` and `flow.skills.marketplace.enabled` stay default false and are only documented.

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: make user documentation, the website docs and the marketplace README complete and accurate for the features landed since v2026.12.2701, ready for launch after Kamran hand-tests tomorrow.
- **Scope**: README.md, docs/site pages (start, writing, diagrams, AI/CLI, knowledge, integrations, reference, comparison guide), media/walkthrough copy, CHANGELOG.md missing entries, ROADMAP.md documentation-debt resolution, and Flow Sheets screenshot reuse. Starts from the `docs-launch-audit` branch (`baa48320`) so its README Flow Home row, roadmap links, hidden-flag settings rows, tour README copy and four screenshots are preserved without duplicate edits.
- **Assumptions / exclusions**: neutral examples only; no machine names; no credential or env reads; no deploy, publish, release build or version bump; no product code or settings changed; no recapture of remaining feature-tour media.
- **Confirmed paraphrase**: overnight docs update using FlowIntel, the changelog and every feature added since v2026.12.2701; coordinate with the `docs-launch-audit` branch and merge cleanly; report changed pages, gaps and residuals in the morning.

## Approaches considered

- **Option 1**: merge the `docs-launch-audit` commits as the branch base and extend the existing pages with the remaining feature facts. Chosen: avoids duplicate edits and conflicts, keeps the existing screenshots/spec 272.
- **Option 2**: start a separate docs branch from develop and resolve conflicts at merge. Rejected: duplicates README/settings/tour edits and risks overwriting spec 272 work.
- **Option 3**: add new pages per feature. Rejected: existing pages already fit; docs-lint navigation and acceptance stay stable with targeted edits.

## Problem

After spec 272, runtime user docs still had stale or missing facts from features landed since v2026.12.2701: the 2D graph engine, Flow Sheets screenshot and spreadsheet distinction, Restore a past version, diagram insert commands and Draw.io fences, `flow doctor` current-release wording, MCP tool hints, theme/font lists (ROADMAP documentation debt), review comments, and two missing changelog entries. The README still showed a non-neutral HR evaluation screenshot from the old feature tour.

## User scenarios

- As a new user, I can read accurate, current descriptions of Flow Home, Flow Sheets, the 2D graph, Page view, review comments and Restore a past version on the site and README.
- As a diagram or agent user, I find the new insert commands, Draw.io fences, `flow doctor`, and MCP/LM tool hints in the docs.
- As a user who changes appearance, I can pick any of the ten presets and fonts from the documented lists and settings table.
- As a reviewer before launch, every changed user-facing example is neutral and no machine name appears in the public docs.

## Requirements

- **FR-001**: README covers review comments, Restore a past version, Flow Sheets and Draw.io fences, current 2D graph behaviour, current CLI/doctor behaviour, and uses neutral examples without the non-neutral spreadsheet image or GIF; the docs landing office card uses neutral Word and spreadsheet images instead of the old feature-tour video.
- **FR-002**: `docs/site` pages accurately cover current features: tour README auto-open, `flow doctor`, Flow Sheets vs spreadsheets, diagram inserts and Draw.io fences, Restore a past version, 2D Constellation Bloom and Reduced motion, build-output exclusions, fonts and ten theme presets, new settings rows, review comments, agent tool hints, current CLI release wording and the Obsidian comparison updates; the old non-neutral office screenshots are not referenced or shipped from the landing assets.
- **FR-003**: `media/walkthrough` copy mentions the current diagram formats and graph views; `CHANGELOG.md` records Restore a past version/Share recovery and the new diagram inserts; `ROADMAP.md` marks the fonts and themes documentation debt documented.
- **FR-004**: The branch starts from `docs-launch-audit` (`baa48320`), keeping its edits and screenshots intact, and passes documentation lints, docs build and harness tests without deploy or publish.

## Clarifications

- None.

## Acceptance criteria

- **AC-001** (Journey, FR-001, FR-002): every changed user-facing page and README states the current feature facts and contains no machine names or non-neutral examples; `git diff` against `docs-launch-audit` shows only additive/corrective docs edits.
- **AC-002** (FR-001, FR-002, FR-003): `npm run lint:docs`, `npm run lint:specs`, `npm run lint:acceptance`, `npm run lint:evals`, `npm run lint:adr-catalog`, `npm run lint:encoding` and `npm run docs:build` pass.
- **AC-003** (FR-004): `npm run test:harness` passes; no publish, deploy, release build or version bump happens.
- **AC-004** (FR-004): The final branch contains `docs-launch-audit`'s two commits (`ca76c0eb`, `baa48320`) as ancestors and a handoff fragment lists changed pages, gaps and residuals.

## Out of scope

- Product code, settings, package metadata, release builds, deployment, publishing, and recapturing feature-tour videos/screenshots.

## Testing

- Layer: documentation checks plus full gate (`harness/config/validation.json`); `FlowHome.vue` and the landing image assets are outside the markdown-only tier.
- Proof: `npm run lint:docs`, `npm run lint:specs`, `npm run lint:acceptance`, `npm run lint:evals`, `npm run lint:adr-catalog`, `npm run lint:encoding`, `npm run docs:build`, `npm run test:harness`, and `npm run gate` for AC-001 through AC-003.

## Files

| File | Role |
| --- | --- |
| `README.md` | Marketplace README feature coverage and neutral media |
| `docs/site/.vitepress/theme/FlowHome.vue` | Neutral office feature card images (replaces old video) |
| `docs/site/public/landing/office-word.webp`, `docs/site/public/landing/inline-spreadsheet.webp` | Neutral landing images; old `office.mp4` and `office-poster.webp` removed |
| `docs/site/01.start/01.get-started.md` | Tour README and `flow doctor` |
| `docs/site/01.start/02.feature-tour.md` | Neutral Things-to-try wording |
| `docs/site/02.writing/01.writing.md` | History restore section |
| `docs/site/03.diagrams/01.diagrams.md` | Inserts, Draw.io fences, Mermaid runtime |
| `docs/site/03.diagrams/02.office-files.md` | Flow Sheets distinction and neutral screenshot |
| `docs/site/04.ai/02.agent-tools-and-cli.md` | Tool hint metadata |
| `docs/site/04.ai/03.cli.md` | Current-release `flow doctor` wording and MCP hints |
| `docs/site/04.ai/04.diagram-tools.md` | Current-release doctor wording |
| `docs/site/05.knowledge/01.knowledge-and-views.md` | Graph engine, Flow Sheets image, themes and fonts |
| `docs/site/06.integrations/01.git-and-export.md` | Restore a past version |
| `docs/site/07.reference/01.settings-and-privacy.md` | New settings rows |
| `docs/site/08.guides/01.obsidian-alternative-vs-code.md` | Flow Home/Sheets, eight formats, date |
| `docs/site/shots/flow-sheets.png`, `media/readme/flow-sheets.png` | Neutral Flow Sheets screenshot |
| `media/walkthrough/toolbar.md`, `media/walkthrough/graph.md` | Walkthrough copy |
| `CHANGELOG.md` | Missing Restore/Share recovery and diagram insert entries |
| `ROADMAP.md` | Font/theme documentation debt marked resolved |
| `src/__tests__/cli/quickWins.test.ts` | Update CLI guide parity expectation to current release wording and `flow doctor` |
| Non-neutral old office screenshots | Removed from docs shots and README media |
| `specs/224-docs-hero-alive-lines/acceptance/docs-hero-alive-lines.evidence.json` | Refreshed `FlowHome.vue` production-surface hash; hero screenshots unchanged |
