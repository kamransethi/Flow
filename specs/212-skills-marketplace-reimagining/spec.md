# Feature Specification: skills-marketplace-reimagining

**Mockup**: `specs/212-skills-marketplace-reimagining/mockup.html`
**Spec**: `212-skills-marketplace-reimagining`
**Created**: 2026-12-23
**Status**: Draft
**Workflow**: mockup-frames

## Sections

- Problem
- Frame requirements
- Decisions
- Behaviour
- Design
- Out of scope
- Testing
- Files

## Problem

The Skills Library takes about 30 seconds to load because `refreshBestSkills` resolves every skill and folder with separate `gh` CLI calls through `createUpstreamResolver`. Its filter bar exposes corporate concepts with no data behind them - Lifecycle, Risk and Audience - and its cards and chrome do not match the shared Flow shell rules from spec 182.

The public LinklyAI `best-skills` leaderboard (`https://github.com/LinklyAI/best-skills`, `data/latest/rankings/best-100.csv`) carries 100 real skills across three platforms (skills.sh 40, ClawHub 27, SkillHub CN 33) with marketplace signals that can replace those invented filters: category, platform, vendor, WIS score, popularity, momentum, buzz, trust, maintenance, installs, 7-day rank change, suite size and quality tier.

This spec reimagines the Skills Library as a tabbed marketplace - Best Skills, My Sources, Installed - with a category sidebar, a data-backed filter rail, a shared-shell detail panel and a single CSV load with client-side filtering (target under 2 seconds, filter response under 100 ms). The committed mockup `specs/212-skills-marketplace-reimagining/mockup.html` is the design source of truth for every frame below.

## Frame requirements

### skills-best-skills

Mockup frame: `skills-best-skills`

The Best Skills catalog renders all 100 ranked skills with the shared shell header, search, sort and data-backed filters.

Required elements from the mockup:

- Shared shell header with brand mark, title, search field, shortcut chip, clear button, refresh, help, settings and overflow menu
- Tabs: Best Skills, My Sources and Installed with skill counts and roving arrow-key navigation
- Filter rail: sort select, platform chips (skills.sh, ClawHub, SkillHub CN), vendor search with suggestions, quality toggles (Certified, Beta, Maintained) and Clear filters
- Category sidebar on wide panes and category chips on narrow panes, with per-category counts
- Skill cards showing rank, name, 7-day rank delta, vendor, description, category, platform, quality tier, suite badge, metric bars, install state, Details and primary Install or Update action
- No-match empty state with Clear filters and Reset search when a query is active
- Polite live region for result counts and filter announcements

Production mapping and design decisions: Replace `src/webview/skills-panel/FilterBar.tsx` corporate filters with the mockup's data-backed controls and `src/webview/skills-panel/skillsModel.ts` filter/sort logic. Cards live in `src/webview/skills-panel/SkillCard.tsx`; category navigation replaces/augments `CategoryRail.tsx`; shell chrome follows spec 182's shared header, search and status bar. Host data loads once from the CSV via `src/services/skillCatalog.ts` and `src/services/bestSkillsCatalog.ts`; no per-skill `gh` resolution on open.

### skills-my-sources

Mockup frame: `skills-my-sources`

Custom GitHub sources stay supported, with clear verification state and safe removal.

Required elements from the mockup:

- My Sources tab with source count, result count and Add source button
- Source rows showing name, Verified or Unverified badge, repository, branch and skill count
- Remove as a red text button with a trash icon; row sets `aria-busy` and disables while pending
- Persistent in-panel status strip with Undo after removal or addition
- Skills from your sources grid using the same catalog cards
- Empty state with Add source action when there are no imported skills

Production mapping and design decisions: Keep the existing source storage and dialogs (`SourceDialogs.tsx`, `AddSkillDialog.tsx`) but restyle rows per the mockup and shared Design rules. `My Sources` reads custom source skills from the snapshot and preserves existing custom sources (`Keep custom sources`). Removal success reports in the polite status strip with Undo; failures remain in the row with an inline reason and Retry in `role=alert`. New sources are marked Unverified until reviewed.

### skills-installed

Mockup frame: `skills-installed`

Installed skills have their own tab, states and distinct empty copy.

Required elements from the mockup:

- Installed tab with installed count and update count in the intro
- Installed skill cards showing Installed state or Update available with a primary Update action
- Empty installation state: "No skills installed yet" with a Browse skills library action
- Filtered no-match state: "No skills match" with Clear filters and Reset search when applicable
- Result count and live announcements

Production mapping and design decisions: Extend `InstalledView.tsx` to render through the shared cards and the distinct empty states. Phase 1 lists installed skills and update state from the existing host catalog; full local-sync management is a later phase (see Out of scope). Install, Update and Undo reuse existing host commands.

### skills-detail — Skill details

Mockup frame: `skills-detail` - Skill details

Selecting Details opens a shared-shell detail pane with metrics, install command, facts and actions.

Required elements from the mockup:

- Detail header with skill name, rank, vendor, category, platform and close button
- Overview badges (category, platform, quality tier, suite, source) and description
- Metrics bars for WIS score, Popularity, Trust, Maintenance, Momentum and Buzz
- Install command block with Copy command
- Details facts: rank, platform, vendor, category, installs, quality tier, 7-day change, source, repository
- Suite members section shown when the skill belongs to a suite
- Open source/page, Copy command and primary Install or Update action; Close returns focus to the trigger

Production mapping and design decisions: Reuse `src/webview/skills-panel/SkillDetail.tsx` and the shared shell panel layout. On desktop it is a side panel; below ~1100 px it becomes an overlay sheet with a backdrop. Copy uses the clipboard API with a fallback and reports in the status strip. Close/Escape restore focus to the opening card button; if the card was re-rendered after an install action, focus falls back to the selected card or active tab.

## Decisions

- **Single CSV load**: Load `best-100.csv` once in the host, cache the normalized snapshot and filter/sort client-side. Remove per-skill `gh` upstream resolution from `refreshBestSkills`/`createUpstreamResolver`; Refresh is an explicit user action. Target: first paint with data under 2 seconds and filter updates under 100 ms.
- **Real data mapping**: `coverage` holds quality tier `C` (Certified) or `B` (Beta); `vendor` blank becomes "Community"; `description` blank renders "No description provided yet."; `maintenance`, `momentum` and `buzz` may be blank and show an em dash while sorting last; `rank_change_7d` supports negative, positive and `new`; `installs` uses the row's platform count with populated fallback; `group_members` splits on `|`; missing install commands show a platform-review explanation instead of a fake command.
- **Three equal platforms**: skills.sh, ClawHub and SkillHub CN are presented as peer platform chips and labels, without ranking one above another in the UI.
- **Tabs and navigation**: Best Skills, My Sources and Installed are a `role=tablist` with counts, `aria-selected` and arrow-key/Home/End switching. Search and filters persist across tabs; each tab keeps its scroll position.
- **Filtering and sorting**: Search covers name, description, vendor, platform, category, tier and suite members. Platform chips multi-select; vendor is a search input with suggestions; Quality toggles filter Certified (`C`), Beta (`B`) and Maintained (`maintenance >= 0.7`); default sort is Recommended (WIS), with Popularity, Momentum, Trust, Maintenance, Rank change 7d, Installs and Rank options. Clear filters resets search, category, platform, vendor, quality and sort.
- **Sources and installs**: Custom sources remain; adding validates `owner/repo` and marks new sources Unverified. Installing from an Unverified source opens a confirmation dialog showing the command (or a platform-review note) with Cancel focused first and the primary action last. Successful installs, updates and source changes report in a persistent status strip with Undo where reversible.
- **Shared shell and theme**: Adopt the shared header/search/status bar and Flow theme contract from spec 182; use existing tokens and components before adding anything new. The mockup's footer shows the shared status bar and theme state; no new theme override is introduced.
- **Accessibility**: All actions are native buttons; visible `:focus-visible` rings; `role=status`/`aria-live=polite` result and status announcements; `role=alert` for inline errors; reduced-motion media query; distinct empty-state copy.

## Behaviour

| Trigger | Result |
| --- | --- |
| Open Skills Library | Single CSV snapshot loads and Best Skills shows 100 skills with default Recommended (WIS) sort; result count announces politely |
| Type in search or press Ctrl/Cmd+F | Search filters the active tab live, shows clear button and result count; Ctrl/Cmd+F focuses and selects search |
| Click a platform chip or quality toggle | Filter toggles apply immediately; active state exposed with `aria-pressed`; Clear filters appears |
| Choose a category or All | Sidebar/chip updates category filter; cards and counts update; Clear filters appears |
| Change sort | Cards reorder by selected signal; missing values sort last; rank tie-breaks |
| Switch tab or use arrow keys | Tab panel changes, query/filter state persists, scroll position per tab is restored |
| Click Install on verified skill | Skill becomes Installed with a status strip and Undo; Installed tab count updates |
| Click Install on Unverified source skill | Confirmation dialog opens with command or platform note, Cancel focused; Cancel leaves state unchanged, Confirm installs with Undo status |
| Click Update on installed skill | Update clears with status and Undo; update count decreases |
| Click Details or a card | Detail panel opens with focus on close; selected card highlighted; on narrow panes overlay appears |
| Click Copy command | Command copied (clipboard fallback) and polite status confirms; disabled with explanation when no command exists |
| Click Open source/page | Opens repo URL if present, otherwise platform URL; no-op disabled when neither exists |
| Press Escape | Closes open menu/dialog/detail in priority order; detail closes and focus returns to trigger |
| Add source | Dialog validates name, owner/repo and branch; new Unverified source appears in My Sources with status |
| Remove source | Row becomes busy/disabled, then disappears; status strip offers Undo which restores it |
| Refresh or overflow Refresh | Catalog refreshes and status reports updated state |
| Empty results or empty installation | Distinct copy and actions: No skills match with Clear filters vs No skills installed yet with Browse skills library |

## Design

Reuse shared Flow tokens, header, search field, buttons, badges, dialogs and status bar from `src/webview/shared/` and spec 182. Card action order is Details (secondary) then Install/Update/Installed (primary last on the right); Remove is red text with a trash icon. Quality badges use the shared success (Certified) and warning (Beta) styles; platform/category/suite use neutral/accent badges. The mockup's desktop layout is a category rail, scrollable content grid and side detail panel; below 1100 px the detail panel is an overlay; below 900 px the rail becomes category chips; below 680 px the header/filter bars wrap. The status strip is persistent inside the panel with Undo and dismiss controls.

## Out of scope

- Full Installed management (local sync, notifications, background update checks) beyond listing existing installed/update state - later phase per the assessment.
- Server-side search, ratings/reviews, paid plans and skill compatibility metadata (not in the CSV).
- Generating install commands for platform rows without a listed command; the UI shows a platform-review fallback instead.
- New dependencies or a new server/backend; CSV loading stays in the extension host.

## Testing

- Unit tests for parsing, filtering, sorting and empty-state logic: `npm test -- src/__tests__/webview/skills-panel/skillsModel.test.ts`, `src/__tests__/services/skillCatalog.test.ts` and `src/__tests__/shared/skillsLibraryFilters.test.ts`.
- Component tests for tabs, cards, detail, source removal and status strip: `npm test -- src/__tests__/webview/skills-panel/SkillsLibraryApp.test.tsx`.
- Playwright webview/panel checks for layout, keyboard flow, responsive overlay and screenshots: `npx playwright test src/__tests__/playwright/skills-panel.spec.ts`.
- Fresh rendered production screenshots captured after implementation, saved beside the acceptance checklist, linked in each completed row, then `npm run acceptance:verify -- specs/212-skills-marketplace-reimagining/acceptance/skills-marketplace-reimagining.md`.
- `npm run gate` (plus `npm run test:visual` for webview/shared CSS and `flow-review` because the change touches `src/shared/`).
- Mockup smoke check during design verified 100 cards, filters, tabs, detail, install/update/undo, source add/remove/undo, untrusted confirmation, mobile layout and zero console errors in headless Chrome.

## Files

| File | Role |
| --- | --- |
| `specs/212-skills-marketplace-reimagining/mockup.html` | Interactive design mockup (4 frames) with 100 real CSV-derived skills |
| `specs/212-skills-marketplace-reimagining/spec.md` | This specification |
| `specs/212-skills-marketplace-reimagining/acceptance/skills-marketplace-reimagining.md` | Frame acceptance checklist (todo until implemented) |
| `specs/212-skills-marketplace-reimagining/acceptance/skills-marketplace-reimagining.frames.json` | Frame manifest extracted from the mockup |
| `.specify/assessments/skills-marketplace-reimagining/` | Pre-spec assessment artifacts (intake, research, problem, concept, decision) |
| `src/webview/skills-panel/` | Implementation target: `SkillsLibraryApp.tsx`, `FilterBar.tsx`, `skillsModel.ts`, `SkillCard.tsx`, `SkillDetail.tsx`, `CategoryRail.tsx`, `InstalledView.tsx`, `SourceDialogs.tsx` |
| `src/services/skillCatalog.ts`, `src/services/bestSkillsCatalog.ts` | Host CSV load/cache and resolver performance fix |
| `src/shared/skillsLibrary.ts` | Shared snapshot/skill types and message contracts |
