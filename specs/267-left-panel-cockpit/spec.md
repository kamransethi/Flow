# Feature Specification: left-panel-cockpit

**Spec**: `267-left-panel-cockpit`
**Mockup**: `(manual)`
**Created**: 2026-12-30
**Status**: Implemented (2026-12-30)
**Workflow**: spec-kit
**Surfaces**: Flow Home left panel (`src/webview/home-panel/`), Flow Sheets webview opened from the panel, frontmatter writeback on disk
**Default state**: On by default with Flow Home (no new flag). Existing `flow.home.enabled` remains deprecated/ignored. Pipeline reads the fixed `status` frontmatter property with no settings.
**Visual evidence**: `specs/267-left-panel-cockpit/evidence/default-240-light.png`, `specs/267-left-panel-cockpit/evidence/default-240-dark.png`, `specs/267-left-panel-cockpit/evidence/default-320-light.png`, `specs/267-left-panel-cockpit/evidence/default-320-dark.png`, `specs/267-left-panel-cockpit/evidence/default-480-light.png`, `specs/267-left-panel-cockpit/evidence/default-480-dark.png`, `specs/267-left-panel-cockpit/evidence/zero-240-light.png`, `specs/267-left-panel-cockpit/evidence/zero-240-dark.png`, `specs/267-left-panel-cockpit/evidence/zero-320-light.png`, `specs/267-left-panel-cockpit/evidence/zero-320-dark.png`, `specs/267-left-panel-cockpit/evidence/zero-480-light.png`, `specs/267-left-panel-cockpit/evidence/zero-480-dark.png`
**Distinct from**: `specs/246-left-panel-one-panel` by replacing Get started, Create and Workspace health with a tier-1 Inbox above a status Pipeline that filters a capped Docs mini sheet with pill writeback. No map, tier 2, LIVE, create/skills/preset chips.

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

- **Goal**: turn the Flow Home left panel into a stewardship cockpit slice 1: tidy the leftovers away, show only tier-1 work first, surface a `status` pipeline that filters a compact Docs sheet, and allow quick status writeback with conflict handling and undo.
- **Scope**: remove Get started, Create and Workspace health; rename attention to Inbox and keep only unresolved review comments and broken links; badge counts tier-1 Inbox items only and clears at zero; Pipeline discovers status values from note frontmatter with fixed known colours and hash-fallback colours for unknown values; Pipeline filters the Docs mini sheet (cap 8, Title + Status columns, Owner at 320px+ via container query, no date column, status pill writeback through `writeSheetProperty` with the Sheets conflict message and undo, Open full sheet); zero and partial frontmatter states; responsive light/dark at 240/320/480; hidden refresh updates only the badge; keyboard and ARIA; migration table; docs in the same slice.
- **Assumptions / exclusions**: the Pepper spec `~/workspace/your_files/flow-left-panel-mvp/SPEC-COCKPIT-V3-LEAN-2026-12-30.md` was not accessible on this machine, so this spec reconstructs slice 1 from the owner brief and reports that. Share work stays compatible with the separate `home-share-flag` branch (spec 266). No map, no tier 2, no LIVE activity, no create/skills/preset chips, no pipeline settings.
- **Confirmed paraphrase**: unattended slice-1 brief; routine implementation choices recorded in Decisions; no publish, no release, no merge without the serial finish token.

## Approaches considered

- **Option 1**: extend the existing spec 246 `homeLeftPanelModel` and `LeftPanel` with a pure `PipelineModel` and Docs sheet, keep Share code untouched, reuse shared Button/Menu/tokens and `writeSheetProperty`/`restoreSheetBytes`. Chosen: smallest complete change, reuses conflict message and atomic writer.
- **Option 2**: build a separate cockpit panel/view. Rejected: duplicates the one-column surface, conflicts with Share flag work and breaks Home entry points.
- **Option 3**: add pipeline configuration for property name and colours. Rejected: brief fixes `status` and wants no pipeline settings.

## Problem

The one-column panel still carries first-run/Create/health leftovers that compete with stewardship work, its Needs attention list mixes non-tier-1 sources and its badge counts share/index interrupts, and there is no direct way to see or update note statuses from the panel. Users need Inbox tier 1 first, a status pipeline over their docs, and a compact docs sheet with safe status writeback.

## User scenarios

- As a Flow steward, I open Flow Home and see tier-1 Inbox items (unresolved comments, broken links) above Pipeline, with the badge matching only those items.
- As a Flow user, I click a Pipeline status chip and the Docs mini sheet filters to matching docs; I edit a status pill, the frontmatter `status` changes on disk, and I can undo or see the Sheets conflict message if the file changed.
- As a user with no or partial frontmatter, I see calm zero/partial states instead of an empty or broken pipeline, and I can set a status on a note from the Docs sheet.
- As a keyboard/assistive-technology user, I can reach header, Inbox, Pipeline filters, status pills and Open full sheet with clear roles and labels.

## Requirements

- **FR-001**: Remove Get started, Create and Workspace health from the left panel and remove the Get started overflow entry; keep Share, Continue, This note and header. No create/skills/preset chips appear in the panel.
- **FR-002**: Inbox shows tier-1 items only: unresolved review comments (`%% Author: text %%`, grouped per file) and broken links (non-placeholder, grouped per file), with Open note actions. Tier-2 sources (share decision/offline, index error, setup blockers, ambiguous links, orphans, placeholders) never appear in Inbox.
- **FR-003**: The sidebar badge equals the tier-1 Inbox count only (comments + broken links); it clears to zero when no tier-1 items remain, and hidden refresh reads only this badge without building a snapshot.
- **FR-004**: Pipeline uses the fixed `status` frontmatter property (case-insensitive spelling), discovers values and counts from indexed workspace docs, has no settings, and assigns known semantic tones plus deterministic hash-fallback tones for unknown values.
- **FR-005**: Selecting a Pipeline filter (`All`, discovered statuses, `No status` when present) filters the Docs mini sheet; the Inbox is always above Pipeline at 240px, 320px and 480px.
- **FR-006**: Docs mini sheet caps at 8 rows after filtering, shows Title and Status columns, shows Owner only at >=320px via a container query, shows no date column, and offers Open full sheet.
- **FR-007**: Editing a Status pill writes the fixed property through `writeSheetProperty` with the row mtime; on conflict the Sheets conflict message is shown and nothing is written; on success the file is re-indexed, the snapshot refreshes, and Undo restores the previous bytes with `restoreSheetBytes` (conflict-safe).
- **FR-008**: Zero and partial frontmatter states render calmly: zero frontmatter shows a guidance line in Pipeline and "No status" in Docs rows; partial frontmatter keeps discovered statuses and adds the No status filter/count; docs with frontmatter but no status are distinguishable from docs with no frontmatter.
- **FR-009**: Keyboard and ARIA: Pipeline filters are toggle buttons with `aria-pressed` in a labelled group; status pill is a labelled menu trigger with a keyboard-navigable menu; sections have labels; focus returns to the trigger after menu close; status feedback uses `role="status"`.
- **FR-010**: Hidden refresh matrix: hidden schedule refresh calls only `readHomeBadge` and never `readHomeSources`; visible refresh builds the snapshot; badge clears when `readHomeBadge` returns zero.
- **FR-011**: Migration table maps removed sections/landmarks and remembered section values (`attention`→inbox, `get-started`→inbox, `create`→docs, `health`→inbox; legacy tabs `note`→note, `workspace`→share, `skills`→docs, `setup`→inbox; focus aliases per D9) with no crash for stored retired values; docs/ADR 0017 and the docs site describe slice 1 and the fixed `status` pipeline with no map/tier2/LIVE.
- **FR-012**: Kill/dogfood check tracker has a dated entry before implementation: at land + 14 days the panel must be open >=4 of 7 days and receive >=3 Inbox actions, else delete the panel; recorded in `harness/state/dogfood-tracker.md`.

## Clarifications

- The referenced Pepper spec was not accessible from this machine; requirements reconstructed from the owner brief and recorded here.

## Acceptance criteria

- **AC-001** (FR-001): Jest model/UI tests and Playwright assert no Get started/Create/Workspace health sections, no Get started overflow item, no create/skills/preset chips.
- **AC-002** (FR-002): `homeLeftPanelModel.test.ts`/`homeSnapshot.test.ts` cover comments and broken links grouped per file and exclusion of tier-2 sources; component tests assert Open note actions.
- **AC-003** (FR-003): badge computation tests assert tier-1 count, zero clear, and ignored share/index interrupts; provider test asserts hidden refresh calls `readHomeBadge` only.
- **AC-004** (FR-004): `homePipelineModel.test.ts` covers status discovery, counts, known tones and deterministic hash fallback for unknown values; no settings added.
- **AC-005** (FR-005): Playwright/visual tests at 240/320/480 assert Inbox appears above Pipeline; chip click filters Docs rows.
- **AC-006** (FR-006): Playwright tests assert 8-row cap, Title+Status columns, Owner visibility at 240 vs 320 and 480, no date column, and Open full sheet posting/opening the sheet.
- **AC-007** (Journey, FR-007): node test for status writeback uses real `writeSheetProperty` on a temp vault, proves frontmatter disk edit, conflict message and undo restore; controller tests cover result messages; Playwright covers pill edit -> posted message and conflict/undo status.
- **AC-008** (FR-008): model and Playwright cover zero-frontmatter and partial-frontmatter fixtures/states; visual evidence includes zero-frontmatter screenshots.
- **AC-009** (FR-009): Playwright keyboard/ARIA test covers Tab order, Enter/Escape on pill menu, focus return, aria-pressed filters and labelled regions.
- **AC-010** (FR-010): `flowHomeViewProvider.test.ts` hidden refresh matrix assertions remain green; hidden badge reflects tier-1 only and hidden CPU/idle measurement recorded in spec evidence.
- **AC-011** (FR-011): `flowHomeState`/state service tests cover the migration table; `lint:docs` passes with ADR 0017 and docs site updated.
- **AC-012** (Journey, FR-012): dated tracker entry exists before the implementation commit; E2E journey covers pipeline filter -> pill edit -> frontmatter on disk -> undo/conflict and tier-1 fix -> badge clears.

## Decisions

- **D1 Status property**: fixed lowercase `status`, matched case-insensitively against existing frontmatter keys.
- **D2 Colours**: known statuses map to shared tone tokens; unknown values hash into the same tone palette.
- **D3 Docs rows**: Title button opens the note; Status pill opens a shared `Menu` of known + discovered values; Owner rendered in DOM and hidden below 320px by container query; no date cell.
- **D4 Writeback**: webview posts `homeSetStatus` / `homeUndoStatus` with the snapshot workspace path; host validates the payload and workspace against the last snapshot/open folders, calls `writeSheetProperty` / `restoreSheetBytes` with a normalised relative path, reindexes and refreshes; conflict shows `SHEET_CONFLICT_REASON`; multi-step undo updates earlier entries' mtimes.
- **D5 Inbox**: unresolved comments scanned from Markdown docs via `listReviewComments`; broken links from Link Health `kind === "broken"` and not placeholder; grouped per file with Open note.
- **D6 Removed sections**: Get started, Create, Workspace health, Get started overflow; state values migrate to remaining sections.
- **D7 Share coordination**: Share components untouched apart from keeping the host Share source compatible with the separate `home-share-flag` branch; no clobber.
- **D8 No-shows**: map, tier 2, LIVE, create/skills/preset chips, pipeline settings.
- **D9 Migration table**: removed remembered sections `attention`→inbox, `get-started`→inbox, `create`→docs, `health`→inbox; legacy tabs `note`→note, `workspace`→share, `skills`→docs, `setup`→inbox; legacy focus aliases graph/linkHealth/plugins/getStarted→inbox, writing→note, integrations→share.
- **D12 Row states**: docs with frontmatter but no status show a `No status` pill; docs with no frontmatter show `No frontmatter`, and the pipeline empty state distinguishes zero vs partial frontmatter.
- **D10 Hidden badge**: comment files are scanned with an mtime+size cache; broken-link files come from the link-health store; hidden refresh CPU measured at ~1.4 ms average per refresh on a 500-doc vault (see `specs/267-left-panel-cockpit/evidence/hidden-refresh-cpu.md`).
- **D11 Reconstruction**: the Pepper spec file was unavailable on this MacBook, so slice 1 was reconstructed from the owner brief; visual evidence uses the Playwright default and zero-frontmatter fixtures plus the real-vault E2E journey in VS Code.

## Out of scope

- Map view, tier-2 Inbox sources, LIVE activity, create/skills/preset chips, pipeline settings, board/kanban drag, publishing/release, Share flag removal (separate branch).

## Testing

- Layer: pure model Jest (`homePipelineModel`, `homeLeftPanelModel`, `homeSnapshot`, `homeSources`), controller/provider Jest, jsdom component Jest, real temp-vault status writeback Jest, Playwright browser harness functional + visual at 240/320/480 light/dark, VS Code E2E journey, docs lints and full gate.
- Proof: focused Jest, Playwright home-panel specs, visual snapshots regenerated and viewed, E2E journey, hidden refresh CPU measurement recorded under evidence, full gate on merged tree.

## Files

| File                                                                                                                                                            | Role                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `src/shared/payloads/homePayloads.ts`                                                                                                                           | Pipeline/Inbox/doc types, status messages, section migration ids |
| `src/features/home/homePipelineModel.ts`                                                                                                                        | Pure status discovery tones, docs rows, zero/partial states      |
| `src/features/home/homeLeftPanelModel.ts`                                                                                                                       | Inbox tier-1 model, badge, removed leftovers, pipeline wiring    |
| `src/features/home/homeSources.ts`                                                                                                                              | Read docs/status/owner/comments, tier-1 badge                    |
| `src/features/home/homeSnapshot.ts`                                                                                                                             | Snapshot wiring + status actions                                 |
| `src/features/home/flowHomeView.ts`, `flowHome.ts`                                                                                                              | Status write/undo host path, hidden refresh                      |
| `src/webview/home-panel/LeftPanel.tsx`, new pipeline/docs component                                                                                             | Cockpit UI, filtering, pill menu, ARIA                           |
| `src/webview/home-panel/home-left.css`, `home-panel.css`                                                                                                        | Tokens-only responsive layout                                    |
| `docs/adr/0017-flow-home-and-vscode-surfaces.md`, `docs/site/05.knowledge/01.knowledge-and-views.md`                                                            | ADR + docs site update                                           |
| `harness/state/dogfood-tracker.md`                                                                                                                              | Dated kill/dogfood check tracker                                 |
| `src/__tests__/features/home/*`, `src/__tests__/webview/home-panel/*`, `src/__tests__/playwright/home-panel*.spec.ts`, `src/__tests__/e2e/36-flow-home.spec.ts` | Tests, fixtures, screenshots                                     |
