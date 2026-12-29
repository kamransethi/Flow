# Implementation Plan: left-panel-one-panel

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-29

## Approach

Compose the existing pure home models (share 237, note, workspace, setup, link-health, recents) into a new pure `buildLeftPanelModel` that emits a `HomeLeftPanel` on `HomeSnapshot`. Render it with one `LeftPanel.tsx` column and delete the tab components. Add section state/migration, interrupt-only badge, lazy listener/poll setup and flag decoupling in the same change.

## Architecture and contracts

- **Layers**: host builder (`src/features/home/`), shared payload types (`src/shared/payloads/homePayloads.ts`), persisted-state helpers (`src/shared/flowHomeState.ts`, `src/services/flowHomeState.ts`), sandboxed webview (`src/webview/home-panel/`). Webview sends only action ids over the existing `HOME_RUN_ACTION` plus `HOME_DISMISS_GET_STARTED`; host→webview adds `HOME_FOCUS_SECTION`. Removed `homeSetTab`, `homeSelectTab`, `homeFixAll`, `homeLinkRelated`, `homePickScope`.
- **State**: `flowHome.section` replaces `flowHome.tab`; `migrateLegacyTab` maps old tabs once and clears the old key. Legacy `.focus` commands and `flow.home.open` map legacy tab names to sections.
- **Flags** (amended 2026-12-29): no flag gates the view or any palette command; `flow.home.enabled` is deprecated/ignored for settings compatibility and Beta labelling is removed. Settings schema regenerated.
- **Lazy**: `FlowHomeViewProvider` calls `onViewResolved` once; `registerFlowHome` creates watchers, poll interval, listeners and initial note touch there. Hidden refresh computes only `computeHomeBadge(lastShare, getFlowStatus().graph)`.

## Files and layers

- Host models/actions: `homeLeftPanelModel.ts` (new), `homeSnapshot.ts`, `homeSources.ts`, `flowHome.ts`, `flowHomeView.ts`, `flowHomeHtml.ts`; Jest features (`homeSnapshot`, `homeLeftPanelModel`, `flowHome`, `flowHomeView`).
- Shared/state: `homePayloads.ts`, `flowHomeState.ts` (shared + service), `skillCommands.ts`; Jest shared + service.
- Webview: `LeftPanel.tsx` (new), `FlowHomeApp.tsx`, `NoteLists.tsx`, `HomeSection.tsx`, `homeActions.ts`, `home-left.css`, `home-panel.css`, `index.tsx`; jsdom `FlowHomeApp.test.tsx`, Playwright `home-panel.spec.ts`, visual `home-panel.visual.spec.ts`; delete tab components and their tests.
- Flags/docs: `package.json` (regenerated config), `settingsRegistry.ts`, `skillsLibraryPanel.ts`, ADR 0017, docs knowledge page; architecture/copy/settings tests.
- E2E: `36-flow-home.spec.ts` updated for one column, interrupt badge and alias focus.

## Risks and out of scope

- Attention opens the note instead of offering inline Fix/Repair; fixing stays in the editor/Diagnostics as requested ("open note first").
- Template discovery is limited to `templates`/`_templates` Markdown notes (max two) from the graph snapshot cache; no new template settings.
- Full `npm run gate` (build/Playwright/E2E/visual) is not run overnight; focused Jest, Playwright home-panel + visual snapshot write, typecheck and CSS/contract lint cover the change; finish-token holder should run gate before finish.
- Visual baselines are macOS-only; evidence PNGs copied under `specs/246-left-panel-one-panel/evidence/`.
