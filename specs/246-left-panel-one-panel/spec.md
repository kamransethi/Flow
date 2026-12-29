# Feature Specification: left-panel-one-panel

**Spec**: `246-left-panel-one-panel` (renumbered from provisional 242 at finish)
**Mockup**: `(manual)`
**Created**: 2026-12-29
**Status**: Implemented (2026-12-29)
**Workflow**: spec-kit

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

- **Goal**: replace the four-tab Flow Home (Note, Workspace, Skills, Setup) with one scrolling left-panel column, so Share, attention items, recent notes, the open note and create actions sit in one calm order. (Amended 2026-12-29 by owner decision: the panel shipped behind the off-by-default `flow.home.enabled` flag; the flag is now dropped properly — panel always available, setting deprecated/ignored, Beta labelling removed.)
- **Scope**: fixed section order with empty sections hidden; header + overflow; spec 237 Share strip/card moved into the column with no Git vocabulary; attention sources with max 3 + View all; Continue max 5; This note (no mini-graph/word count/tags); Create; collapsed Workspace health; first-run Get started checklist; interrupt-only badge; designed states; flag decoupling, lazy listeners/poll, tab migration, legacy focus aliases, ADR 0017 and docs page updates.
- **Assumptions / exclusions**: Skills Library keeps its own panel; neither surface has a feature flag (amended 2026-12-29); remembered tab migrates to a focused section; offline/no-Git/no-remote states stay in the spec 237 Share card; New note creates `Untitled.md` (or next number) in the workspace root; From template quick-picks up to two notes under a `templates`/`_templates` folder.
- **Confirmed paraphrase**: unattended overnight brief, Kamran full approval within scope; routine choices answered from the brief and recorded in Decisions; no owner questions; no merge, finish or publish.

## Approaches considered

- **Option 1**: keep the four tabs and reorder sections. Rejected: the brief asks for one scrolling column with no tabs and the tabs were the clutter.
- **Option 2**: rewrite every model. Rejected: reuse the 237 share models/card, link-health, recents, note/workspace/setup builders and compose them in one new pure left-panel builder.
- **Option 3**: compose the existing pure models into `HomeLeftPanel` in `homeLeftPanelModel.ts`, render one `LeftPanel.tsx` column, delete the tab components/MiniGraph. Chosen.

## Problem

The four tabs split one job across screens: Share hid on non-Workspace tabs, plumbing (graph/index/plugins) competed with daily work, Skills was a second marketplace beside the panel, and the badge was noisy because it counted link totals per note.

## User scenarios

- As a Flow Home user, I open the sidebar and see Share state, anything that needs me, recent notes, the open note and create actions in one scroll, with no tabs to hunt through.
- As a Flow user, the panel is simply there in the Activity Bar on a clean profile; a legacy `flow.home.enabled: false` in settings changes nothing, and Skills Library commands work independently.
- As an upgrading user, my old remembered tab opens the new panel on the matching section and old `.focus` keybindings still open Home on the right section.

## Requirements

- **FR-001**: Flow Home renders one scrolling column with no tabs in the fixed section order: header, Share, Needs attention, Get started (first run), Continue, This note, Create, Workspace health; empty sections disappear.
- **FR-002**: Header shows Flow, a New note action and an overflow menu with Skills library, Get started, Settings and Show log; no search field and no gear button.
- **FR-003**: Shared Flow components/tokens and the existing spec 237 share model/card are reused as-is; the panel adds no duplicate share model and no Git vocabulary.
- **FR-004**: Needs attention appears only when there is at least one item, shows at most three with View all, and draws only from share decision/conflict, failed share/offline, index error, setup blocker, and broken/ambiguous links (open-note action first). Orphans and placeholders never appear. Each item is one plain problem with one action.
- **FR-005**: Sync/Share keeps spec 237 exactly (five-state strip, Share card, Get latest, Save & share N, last-shared footer, History) in its new column position with no Git vocabulary; clicking the strip scrolls to the Share card.
- **FR-006**: Continue shows up to 5 recent notes.
- **FR-007**: This note appears only when a workspace note is open; it shows up to 5 linked-from and 5 outgoing notes each with Show all, plus Open full graph and Show in graph; no mini-graph, word count or tags.
- **FR-008**: Create offers New note and From template (two actions total; the template picker lists at most two template notes).
- **FR-009**: Workspace health is collapsed by default and contains totals, index state rows, Quick scan and Rebuild.
- **FR-010**: The first-run Get started checklist renders above Continue and disappears when completed or dismissed.
- **FR-011**: The sidebar badge is interrupt-worthy only: share decision/conflict, failed share (offline), index error. Unshared changes, team updates, link totals, orphans and placeholders never badge.
- **FR-012**: Designed states render as one calm line with at most one action: no folder, empty folder, restricted mode, note outside workspace, indexing, index error; no Git, no remote and offline/fetch-failed are the Share card's calm lines.
- **FR-013** (amended 2026-12-29): no feature flag gates the panel, its palette commands or the Skills Library; `flow.home.enabled` stays declared only as a deprecated, ignored setting for `settings.json` compatibility, with no Beta labelling anywhere. Settings schema regenerated from the registry.
- **FR-014**: No cost while Home is off, closed or hidden: watchers, poll timer and editor/index/config/git listeners are created on first view resolve; snapshots build on open and on change while visible; hidden refresh updates only the badge; `retainContextWhenHidden` stays false.
- **FR-015**: The remembered `flowHome.tab` key migrates once to `flowHome.section` and is cleared; legacy `flow.view.*.focus` aliases and `flow.home.open` legacy tab names open Home and focus the matching section.
- **FR-016**: ADR 0017 and the docs site Flow Home section describe the one-column panel, flag decoupling and badge rules; focused tests, keyboard pass and light/dark screenshots at 240px, 320px and 480px are recorded.

## Clarifications

- None (unattended; routine choices recorded in Decisions and handoff).

## Acceptance criteria

- **AC-001** (FR-001): `FlowHomeApp.test.tsx` and `home-panel.spec.ts` assert no tabs, one column and the section order; `homeSnapshot.test.ts` covers empty-section/health data.
- **AC-002** (FR-002): `FlowHomeApp.test.tsx` and `home-panel.spec.ts` assert Flow, New note, overflow items and no search/gear; overflow actions post their ids.
- **AC-003** (FR-003): existing `ShareCard.test.tsx` and share model tests stay unchanged/green; `FlowHomeApp.test.tsx` renders the reused ShareCard; copy guards and CSS token lint pass.
- **AC-004** (FR-004): `homeSnapshot.test.ts` / `homeLeftPanelModel.test.ts` cover attention sources, open-note links, no orphans/placeholders, setup blocker and badge; `FlowHomeApp.test.tsx` / `home-panel.spec.ts` cover max 3 + View all and hidden-at-zero.
- **AC-005** (FR-005): existing `ShareCard.test.tsx` stays green; `FlowHomeApp.test.tsx` / `home-panel.spec.ts` assert strip/card in the column and no `git` vocabulary.
- **AC-006** (FR-006): `FlowHomeApp.test.tsx` asserts Continue lists at most 5.
- **AC-007** (FR-007): `FlowHomeApp.test.tsx` asserts This note only for an open note, 5+Show all each side, graph actions, no words/tags/mini-graph.
- **AC-008** (FR-008): `FlowHomeApp.test.tsx` asserts the two Create buttons and posts `fromTemplate`; `homeSnapshot.test.ts` asserts the action ids exist.
- **AC-009** (FR-009): `FlowHomeApp.test.tsx` asserts health is closed by default and opens totals/index/Quick scan/Rebuild.
- **AC-010** (FR-010): `FlowHomeApp.test.tsx` asserts Get started above Continue and absent when self-deleted.
- **AC-011** (FR-011): `homeSnapshot.test.ts` proves interrupt-only badge counts and `flowHomeView.test.ts` proves the controller posts it; no link/update totals badge.
- **AC-012** (FR-012): `homeSnapshot.test.ts` covers all panel state kinds; `FlowHomeApp.test.tsx` / `home-panel.spec.ts` assert one calm line with at most one action; ShareCard tests cover its calm copy.
- **AC-013** (FR-013): `flowHomeContributions.test.ts` asserts the view and panel/Skills palette commands carry no `when` gate and the setting is described as deprecated/ignored with no Beta label; `settingsRegistry.test.ts` asserts the deprecated entry; E2E `33-activation.spec.ts` proves the panel is visible on a clean profile even with a legacy `flow.home.enabled: false`.
- **AC-014** (FR-014): `flowHome.test.ts` asserts no listeners/watchers/poll before first resolve and that they start after; existing test asserts `retainContextWhenHidden: false`; hidden path updates only badge.
- **AC-015** (FR-015): `flowHomeState.test.ts` (service + shared) cover section round-trip, legacy tab migration and clearing; `flowHome.test.ts` covers legacy tab names and `.focus` aliases mapping to sections.
- **AC-016** (FR-016): docs/ADR lint passes; `home-panel.spec.ts` keyboard test passes; visual spec plus evidence screenshots under `specs/246-left-panel-one-panel/evidence/`.

## Decisions

- **D1 Header**: Flow brand left; New note icon button and shared `MenuButton` overflow (Skills library, Get started, Settings, Show log); search and gear removed.
- **D2 Share**: strip stays under the header on the column; its click scrolls to the Share card (same column) instead of switching tabs; 237 models/card unchanged.
- **D3 Attention**: link problems aggregate per file (highest impact first) with one "Open note" action to the issue location; share decision uses Resolve, offline uses Try again (`flow.home.retryShare`), index error uses Show log, setup blocker uses its row action/settings; webview shows 3 then View all toggles client-side.
- **D4 Badge**: `computeHomeBadge(share, graphStatus)` counts decision + offline + index error only; hidden refresh reuses last snapshot share + current graph status.
- **D5 States**: panel state line covers noFolder, emptyFolder, restricted, outside, indexError, indexing (precedence: noFolder → restricted → emptyFolder → outside → indexError → indexing); noGit/noRemote/noUpstream/offline stay in the Share card copy to avoid duplication.
- **D6 Create**: New note creates unique `Untitled.md`/`Untitled N.md` at workspace root via existing `createNoteFromTemplate`; From template opens a QuickPick of at most two notes under `templates`/`_templates`.
- **D7 Migration**: old tabs map note→note, workspace→share, skills→create, setup→health into `flowHome.section`, legacy key cleared; legacy `.focus` aliases map graph→health, linkHealth→attention, writing→note, integrations→share, plugins→health, getStarted→get-started.
- **D8 Flags** (superseded 2026-12-29): originally `flow.home.enabled` gated only the panel commands/view; owner decision dropped the flag properly — view and palette `when` gates removed, status-bar/link-health/settings-UI reads removed, setting deprecated/ignored, Beta labelling removed.
- **D9 Lazy**: listener/watcher/poll setup runs once on first `resolveWebviewView`; provider and commands register cheaply; `retainContextWhenHidden` stays false.
- **D10 Deletions**: SkillsTab, SetupTab, MiniGraph, NoteTab, WorkspaceTab, AttentionGroup, HomeFooter, homeSkillsModel and homeLinkActions are removed from the panel; shared builders/tests kept where still reused.
- **Renumber**: provisional 242 collided with diagram-tools; renumbered to 246 at finish.

## Out of scope

- Publish/release (default-on was out of scope until the owner's 2026-12-29 flag-drop decision, now FR-013), Views/Bases/Sheets in the panel, tasks, explorer/graph clones, skills tab, settings clone, drafts/PRs, pinned, AI chat, new Git behaviour beyond 242/237.

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?` — pure models and controller via Jest features; webview components via jsdom Jest; real panel bundle via Playwright browser harness; VS Code activation/menus via E2E (updated spec, run in gate); docs via doc lints.
- Proof: focused Jest (`src/__tests__/features/home`, `src/__tests__/webview/home-panel`, flowHomeState service/shared, settingsRegistry, flowHomeContributions, webviewSurfaceChrome, copyGuards); Playwright `home-panel.spec.ts` (7 passed) and visual snapshots (6); `lint:css`, `lint:message-contracts`, typecheck; full `npm run gate` green (2026-12-29).

## Files

| File | Role |
| --- | --- |
| `src/features/home/homeLeftPanelModel.ts` | Pure one-column panel model: header, attention, states, badge, health, this-note |
| `src/features/home/homeSnapshot.ts`, `homeSources.ts`, `flowHomeView.ts`, `flowHome.ts`, `flowHomeHtml.ts` | Snapshot wiring, lazy setup, new commands, section focus, template helper |
| `src/webview/home-panel/LeftPanel.tsx`, `FlowHomeApp.tsx`, `NoteLists.tsx`, `HomeSection.tsx`, `homeActions.ts`, `home-left.css`, `home-panel.css` | One-column UI, header/menu, sections, compact list, styles |
| `src/shared/payloads/homePayloads.ts`, `src/shared/flowHomeState.ts`, `src/services/flowHomeState.ts`, `src/shared/skillCommands.ts` | New snapshot/panel types, section migration, Skills command id |
| `src/features/skillsLibraryPanel.ts`, `src/config/settingsRegistry.ts`, `package.json` | Flag decoupling and schema regeneration |
| `docs/adr/0017-flow-home-and-vscode-surfaces.md`, `docs/site/05.knowledge/01.knowledge-and-views.md` | ADR and docs page rewrite |
| `src/__tests__/features/home/*`, `src/__tests__/webview/home-panel/*`, `src/__tests__/playwright/home-panel*.ts`, `src/__tests__/e2e/36-flow-home.spec.ts` | Tests, fixtures, screenshots |
| `specs/246-left-panel-one-panel/*` | Spec, plan, tasks, checklist, evidence screenshots |
