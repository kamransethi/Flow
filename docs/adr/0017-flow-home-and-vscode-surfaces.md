---
id: "0017"
title: "Flow Home and VS Code surfaces"
status: active
date: "2026-10-30"
---

# ADR 0017 — Flow Home and VS Code surfaces

## Rule

### Flow Home sidebar

One `WebviewView`, `flow.view.home` ("Home"), is the only view in the `flow` Activity Bar container.

- **One scrolling column — stewardship cockpit slice 1 (Spec 267).** Fixed order: header (Flow, New note, overflow: Skills library when `flow.skills.marketplace.enabled`, Settings, Show log), Share (spec 237 strip and card, only when `flow.home.share.enabled`), Inbox (only when >0; max 3 + View all), Pipeline, Docs mini sheet, Continue (recent notes max 5), This note (only for an open workspace note). Get started, Create and Workspace health are removed, as is the Get started overflow item; there are no create/skills/preset chips, no map, no tier-2 Inbox sources and no LIVE activity.
- **Inbox tier 1 only.** Inbox items are unresolved review comments (`%% Author: text %%`, grouped per file) and broken links (non-placeholder, grouped per file), each with Open note. Tier-2 sources (share decision/offline, index error, setup blockers, ambiguous links, orphans, placeholders) never appear in Inbox.
- **Badge.** The sidebar badge equals the tier-1 Inbox count only and clears to zero when no comments or broken links remain. Hidden refresh reads only this badge (comment files cached by mtime+size, broken-link files from the link-health store), never a snapshot or Git state.
- **Pipeline and Docs mini sheet.** Pipeline uses the fixed `status` frontmatter property (case-insensitive key) with no pipeline settings; it discovers values and counts from indexed Markdown docs. Known statuses get shared semantic tones; unknown values use a deterministic hash-fallback tone. Pipeline filters the Docs mini sheet: cap 8 rows after filtering, Title and Status columns, Owner only at >=320px via container query, no date column, status pill writeback through `writeSheetProperty` with the Sheets conflict message and undo through `restoreSheetBytes`, plus Open full sheet (`flow.openSheets`). Zero frontmatter and partial frontmatter (missing status) render calm states and a No status filter/pill; a status edit on a note without frontmatter creates it.
- **Designed states.** No folder, empty folder, restricted mode, note outside workspace, indexing and index error render as one calm line with at most one action. No Git/no remote/offline live in the Share card copy (spec 237). No Git vocabulary on the surface.
- **Keyboard and ARIA.** Pipeline filters are toggle buttons with `aria-pressed` in a labelled group; the status pill is a labelled menu trigger with a keyboard-navigable menu and focus return; status feedback uses `role="status"`.
- **Feature flags (Specs 266, 268).** Flow Home itself is always available: the view and its palette commands carry no `when` gate, and there is no Beta labelling. `flow.home.enabled` remains declared only as a deprecated, ignored setting so existing `settings.json` files stay valid; no code reads it. The experimental Share surfaces (strip, card, automatic remote checks) are off by default behind hidden `flow.home.share.enabled`; explicit share commands remain registered. The skills marketplace is off by default behind hidden `flow.skills.marketplace.enabled`: the Home Skills library overflow entry and `flow.skills.*` handlers are inert, and the palette entries `flow.skills.openLibrary`, `flow.skills.updateAll` and `flow.skills.addSource` use `when: config.flow.skills.marketplace.enabled`. Bundled agent-skill writer commands are not marketplace-gated.
- **No cost while closed or hidden.** Command and provider registration are cheap; watchers, poll timer, and editor/index/config/git listeners are created on first view resolve. Snapshots are built on open and on change while visible. When hidden only the interrupt badge updates. `retainContextWhenHidden` stays `false` (spec 235). Polling runs only while the view is visible.
- **State and migration.** `src/services/flowHomeState.ts` holds recent notes per workspace and the focused section (`flowHome.section`). Remembered removed section ids migrate: `attention`→inbox, `get-started`→inbox, `create`→docs, `health`→inbox. The retired `flowHome.tab` key migrates once to its section (`note`→note, `workspace`→share, `skills`→docs, `setup`→inbox) and clears. Legacy focus aliases map `graph`/`linkHealth`/`plugins`/`getStarted`→inbox, `writing`→note, `integrations`→share. Inside the panel the user scrolls; `flow.home.open` and the legacy `<view id>.focus` aliases open Home and focus the matching section.
- **Host builds a snapshot.** `src/features/home/homeSources.ts` reads live state; the pure builders `homeLeftPanelModel.ts`, `homePipelineModel.ts`, `homeNoteModel.ts`, `homeWorkspaceModel.ts`, `homeSetupModel.ts`, `homeShareModel.ts` and `homeRows.ts` turn it into one plain `HomeSnapshot` (`homeSnapshot.ts`). `src/features/home/flowHomeView.ts` (provider and controller) posts it to the webview; `homeStatusWrite.ts` owns status writeback and undo.
- **Action ids, not commands.** Each row carries an action id. The webview may send only an id that is in the host's last snapshot; the controller maps it to a command or a share action. There is no generic `runCommand` message. Messages are typed in `src/shared/payloads/homePayloads.ts`; host→webview `homeFocusSection` scrolls and opens the named section, and `homeStatusResult` reports writeback/conflict/undo feedback. Status edits are validated and written host-side through `writeSheetProperty`.
- **Placeholder rule in Home only.** `src/shared/placeholderLinks.ts` treats links such as `[[tbd]]`, `[[todo]]` or `[text](link)` as placeholders. Only Flow Home applies it, to count them apart from real problems. Link Guardian, the Problems panel and the graph are unchanged.
- **Bundle.** React webview in `src/webview/home-panel/`, built to `dist/home-panel.js` and `dist/home-panel.css`, each with a byte budget in `scripts/lib/bundleBudgets.js`. Legacy Skill/Setup/MiniGraph tabs are demoted out of the panel; Skills Library is its own webview panel.

### Status bar and notifications

- **One shared Flow status bar, no native items.** The status items render inside every document/panel webview's shared Flow status bar (`src/webview/shared/flowStatusbar.ts` + `components/FlowStatusbar.tsx`); no native VS Code status bar item is created, so Graph, Writing, links, words and updates never appear twice. `src/services/flowStatusState.ts` holds the plain state; `src/features/flowStatusModel.ts` turns it into text, tooltip, command and background; `src/features/flowStatusBar.ts` broadcasts a `FlowStatusbarSnapshot` over `FLOW_STATUS_UPDATE` and answers `FLOW_STATUS_REQUEST`. Warning and error set a status background tone, never a text colour alone. A new indicator publishes state there instead of creating a bar item.
- **One transient success flash.** `flashSuccess(message)` (`core/notifications.ts`) publishes to `src/core/successFlash.ts`; the broadcast snapshot carries it and the shared Flow status bar renders a green `$(check)` for 5 seconds (`SUCCESS_FLASH_MS`). A new flash replaces the current one and restarts the timer; flashes never queue. Clicking runs its command (default `flow.flow.showLog`, the Flow Output log). Green means "done and succeeded" only: never progress, warning, failure or a neutral notice. There is still no webview toast (DESIGN.md § 8.6).
- **Shared theme and mode controls.** The same component carries the theme picker and one sun/moon toggle button on every covered document/panel surface: Markdown editor, Office, PDF, spreadsheet, diagram viewer, BPMN, drawing, HTML outline, Graph and `.ofk` file editor. Host providers call `handleFlowChromeMessage` (`src/editor/flowChromeBridge.ts`) for `FLOW_STATUS_REQUEST`, theme-key `UPDATE_SETTING` and allow-listed `RUN_HOST_COMMAND`; the editor uses its router plugin (`flowChromeHandler.ts`). Settings, Skills Library and Flow Home keep their own chrome, and the embedded OpenFlowKit canvas keeps its third-party top bar.

### Link health

- **One store.** `LinkHealthStore` (`src/features/flow/linkGuardian/linkHealthStore.ts`) feeds Home, the Problems-panel diagnostics (source "Flow links") and the Markdown quick fixes, so they cannot disagree. A fix is a single-line edit computed from the document's current text; the file is saved only when it had no other unsaved changes. The Explorer folder scope applies to Home only. The same store feeds Properties → Issues: `linkHealthDocumentFeed.ts` sends each open Flow editor its own issues as `LINK_HEALTH_DOCUMENT_REPORT` on every change and when the webview becomes ready.
- **Entry point.** The Graph status item with link problems runs `flow.linkHealth.showIssues`: in the active Flow editor it posts `OPEN_PROPERTIES_TAB { tab: "issues" }`; with no Flow editor it opens Home on the Inbox section.

### Webview → host commands

The editor webview runs a VS Code command only through `RUN_HOST_COMMAND { command, args? }` (`webview/core/hostCommands.ts` → `editor/handlers/hostCommandHandler.ts`). The host runs ids on `HOST_COMMAND_ALLOW_LIST` (`shared/payloads/hostCommandPayloads.ts`) with plain scalar args, and logs and ignores anything else. A new id goes on the list only if it is safe to run without confirmation. The Properties → Issues empty state uses it for "Open Link health" (`flow.fixBrokenLinks`).

### Menus

Flow items in the Explorer and the editor title sit under one "Flow" submenu. Every user-facing command is under the Flow category with a verb-first sentence-case title; internal commands are hidden from the palette. Command ids and setting keys never change.

## Enforcement

- `src/__tests__/architecture/flowHomeContributions.test.ts` (container, single view, commands, aliases, menus, submenus, walkthrough, keybinding, flag decoupling, walkthrough files shipped in the .vsix).
- Jest tests for each Home model under `src/__tests__/features/home/` (including `homePipelineModel.test.ts`, `homeStatusWrite.test.ts`, `homeBadge.test.ts`); `flowHome.test.ts` proves lazy listener/poll registration and migration; Playwright home-panel functional and visual specs cover the cockpit at 240/320/480px light/dark, keyboard/ARIA, zero/partial frontmatter and pill writeback feedback; E2E `36-flow-home.spec.ts` covers the filter → pill edit → frontmatter → undo/conflict → badge-clear journey.
- `src/__tests__/features/flowStatusModel.test.ts` and `flowStatusBar.test.ts` (ids, order, backgrounds, snapshot broadcasts, no native items).
- `src/__tests__/architecture/webviewSurfaceChrome.test.ts` (every build entry classified; covered surfaces init theme, mount the shared status bar and route the host bridge).
- `src/__tests__/features/flow/linkGuardian/linkHealth*.test.ts` (Home, fixes, diagnostics, entry points).
- `src/__tests__/editor/handlers/hostCommandHandler.test.ts` (allow-list accept/reject).
- `lint:command-registration`, `lint:message-contracts`, `lint:arch`; `verify-build.js` checks the bundle budgets.

## Why

The graph, presentation and settings were only reachable by recognising an icon, eight status bar items competed for space, and "Fix broken links" listed problems without fixing them. Six tree views gave a column of headings, no room for explanation and no theming, and the badge counted every workspace issue so it was rarely zero. One themed Home webview shows what the open note needs first, groups workspace and setup items by task, and keeps Home, diagnostics and fixes consistent through one link-health store. Spec 246 collapsed the four tabs into one scrolling column so Share, attention, recents and the open note sit in one calm order; spec 267 reshaped it into the stewardship cockpit (tier-1 Inbox, status Pipeline and Docs mini sheet), moved Skills into its own surface, and made the badge interrupt-only.

## Consequences

- A new section or row is a builder change plus an action id, not a new view; Home gets a fixed budget for its React bundle.
- A new status indicator extends the state in `flowStatusState.ts` and the model, not a second status bar; a new webview surface must mount the shared Flow status bar/theme control and be classified in `webviewSurfaceChrome.test.ts`.
- The badge cannot be set before the webview view resolves; the `*.focus` aliases keep keybindings and links working and are removed only with a notice.
- Flow Home is always available; `flow.home.enabled` is deprecated and ignored, kept only for settings compatibility. Share and the skills marketplace are hidden behind default-off flags `flow.home.share.enabled` and `flow.skills.marketplace.enabled`.
- Deferred: New note from template picker beyond two templates, Linked work, Pinned and Hubs, drag to insert, drop to convert.

## Alternatives rejected

- Keep the tree views and add a welcome view: no per-note content, no theming.
- A generic `runCommand` message from the webview: any compromised page script could run any command.
- Apply the placeholder rule in the link-health store: it would hide real problems from the Problems panel and quick fixes.
- A four-tab sidebar with Skills and Setup tabs: puts settings/plumbing beside daily work; Skills Library is its own panel and settings/health collapse.
- A badge counting unshared changes or team updates: noisy; only decisions, failed shares and index errors interrupt.
