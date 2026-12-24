# Tasks: evening-mode

**Input**: [spec.md](spec.md), [plan.md](plan.md)

> plan.md §1 lists every verified fact with `file:line` evidence; read it
> before coding. Work in a feature worktree (`npm run feature:start -- evening-mode`);
> finish with the gate and `feature:finish --spec specs/208-evening-mode`.
> The change touches `src/shared/` and message payloads, so `flow-review` is
> mandatory before the gate.

## Phase 1: Shared mode model and host wiring

- [x] T001 Add `FlowThemeMode`, `toFlowThemeMode`, `chromeThemeFor` and `contentThemeFor` to `src/shared/flowThemeHtml.ts`, and render the mode into `flowHtmlAttrs`/`flowBodyThemeAttr` per plan §W1; extend `src/__tests__/shared/flowThemeHtml.test.ts` for the mapping and per-mode attribute output (FR-002)
- [x] T002 Widen `ThemeMode` in `src/config/themeSetting.ts` to include `evening`, with the explicit-value narrow accepting it and the legacy fallback unchanged; extend `src/__tests__/config/themeSetting.test.ts` (FR-001, AC-001)
- [x] T003 Update the `theme` entry in `src/config/settingsRegistry.ts` (enum, enumDescriptions, description), run `npm run generate:settings-schema`, and confirm registry/schema parity in `npm run lint:arch`; update the header comment in `src/shared/flowThemePresets.ts` (FR-001, AC-001)
- [x] T004 Widen the `FLOW_THEME_UPDATE` payload in `src/shared/messageTypes.ts` to carry the mode, switch `broadcastFlowTheme` to `toFlowThemeMode`, and narrow the theme key in `src/editor/flowChromeBridge.ts` with the mode helper; extend `src/__tests__/services/flowThemeBroadcaster.test.ts`, `src/__tests__/features/activation/flowTheme.test.ts` and `src/__tests__/editor/handlers/flowChromeHandler.test.ts`; run `src/__tests__/config/themeMigration.test.ts` untouched and green (FR-001, FR-003, AC-001)
- [x] T005 Keep the `themeOverride` wire field carrying the mode in `src/editor/webviewSettingsSync.ts` (comment update only) and apply it as a mode in `src/webview/webviewSettings.ts` per the plan §W3 snippet (FR-001, FR-003)

## Phase 2: Webview theme runtime

- [x] T006 Rename `applyFlowTheme` to `applyFlowMode` with the mode parameter and implement the attribute contract of plan §2.2 (root chrome scope, `data-flow-mode`, `[data-flow-content]` re-stamping, `FlowThemeChange` event detail); update every caller found with `rg -n "applyFlowTheme\\(" src` (FR-002)
- [x] T007 Add `getFlowMode`, scope-aware `getFlowTheme(el)`/`getFlowThemePreset(el)`, `markContentScope` and `applyThemeScope`, and convert `initFlowTheme`/`onFlowThemeChange` to the mode API keeping `lockToDark`; extend `src/__tests__/webview/shared/flowTheme.test.ts` per plan §W8 (FR-002, AC-002, AC-004)
- [x] T008 Update the remaining `onFlowThemeChange` subscribers found with `rg -n "onFlowThemeChange\\(" src` to the change-object signature (ExcalidrawApp is handled in Phase 5) (FR-002, FR-003)

## Phase 3: Content scopes

- [x] T009 Call `markContentScope(paper)` at paper creation in `src/webview/utils/editorMeta.ts` and confirm the meta bar, editable root and embedded blocks inherit the light scope in Evening (FR-002, FR-004, AC-002)
- [x] T010 Mark the drawing panel's `drawing-panel-canvas` container and drive the Excalidraw `theme` prop from the content theme in `src/webview/excalidraw-panel/ExcalidrawApp.tsx` (plan §W5) (FR-004, AC-006)

## Phase 4: Origin-scoped overlays

- [x] T011 Copy the anchor's theme scope in `showFloating` and add `themeOrigin` to `FloatOptions` in `src/webview/core/uiDomOverlays.ts` (plan §W6, one call only — the file is 746 lines) (FR-005, AC-004)
- [x] T012 Add `origin` to `OpenContextMenuOptions` in `src/webview/core/uiDomContextMenu.ts` and pass the invoking element at the four call sites listed in plan §W6; extend `src/__tests__/webview/ui/uiContextMenu.test.ts` for origin scoping (FR-005, AC-004)
- [x] T013 Pass origins for the body-appended overlays listed in plan §W6 (suggestion list, block selection bar, link preview tooltip, link popover, emoji picker, icon picker) and forward `themeOrigin` through `FloatingBar` from the selection bar (FR-005, AC-004)

## Phase 5: Imperative colour consumers

- [x] T014 Make `buildMermaidConfig` scope-aware and thread the diagram wrapper through the Mermaid render path (`src/webview/extensions/mermaidTheme.ts`, `src/webview/extensions/mermaid.ts`); extend `src/__tests__/extensions/mermaid/mermaid-color-scheme.test.ts` (FR-004, AC-003)
- [x] T015 Resolve the OFK embed render theme from the embed card's scope and make the emoji picker read its colours from its own scoped element (`src/webview/extensions/ofkRenderClient.ts` call sites, `src/webview/features/emojiPicker.ts`) (FR-004, AC-003)

## Phase 6: Mode controls and settings UI

- [x] T016 Run `npm run mockup:new -- evening-mode --html <mockup.html>` and fill every required frame item for the three-state status-bar control and the Settings mode row before touching production UI <!-- lint-docs-ignore --> (FR-003, AC-005)
- [x] T017 Add the `sun-horizon` icon through `scripts/generate-phosphor-chrome-icons.js` plus `npm run generate:phosphor-icons`, and convert the status-bar mode button to the three-mode cycle with per-mode icon and label in `src/webview/shared/flowStatusbar.ts` (plan §W4) (FR-003, AC-005)
- [x] T018 Replace the Settings page mode row with the three-option select in `src/webview/settings/pages/editorPage.ts` (FR-001, AC-001)

## Phase 7: Browser-level tests

- [x] T019 Add the Evening Playwright frames to `src/__tests__/playwright/themes.spec.ts` per plan §W8 (chrome dark, paper light on `flow` and one curated preset, embedded Mermaid/code/table light, category chooser light from the meta chip and dark from the properties panel, mode cycle persistence, drawing panel Evening) (FR-002, FR-003, FR-004, FR-005, AC-002, AC-003, AC-004, AC-005, AC-006)
- [x] T020 Add the Evening case to `src/__tests__/e2e/07-mermaid.spec.ts` and an Evening visual capture following the existing dark pattern; confirm Daylight and Night baselines are byte-identical (FR-006, AC-007)
- [x] T021 Complete each mockup/acceptance row with `npm run acceptance:verify -- <file>` and fresh Evening screenshots (FR-003, FR-004, AC-005, AC-006)

## Phase 8: Decision record and docs

- [x] T022 Create the three-mode ADR with `npm run adr:new` (rule, attribute contract, scope and origin rules, classification, supersession note for ADR 0004's two-mode rule) and regenerate the catalog with `npm run generate:adr-catalog` (FR-007, AC-008)
- [x] T023 Update `harness/docs/DESIGN.md` §1 and §8.6, `docs/site/07.reference/01.settings-and-privacy.md`, `docs/site/02.writing/01.writing.md`, `README.md` and the `AGENTS.md` settled-decision row (FR-007)

## Phase 9: Verification

- [x] T024 Run the focused suites from Phases 1–7, then the mandatory `flow-review`; fix findings and re-run the focused checks (FR-001 through FR-007)
- [x] T025 `npm run gate` green on the committed HEAD (visual tier included: `src/webview/` and `src/shared/` change), matched `npx playwright test src/__tests__/playwright/themes.spec.ts` and `npm run test:e2e -- src/__tests__/e2e/07-mermaid.spec.ts`, all tasks above checked, spec status set, `harness/state/HARNESS-FEEDBACK.md` row recorded, then `npm run feature:finish --spec specs/208-evening-mode` (FR-001 through FR-007, AC-001 through AC-008) <!-- lint-docs-ignore -->
