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

- **One scrolling column, no tabs (Spec 246).** Fixed section order: header (Flow, new note, overflow: Skills library, Get started, Settings, Show log), sync/share (spec 237 strip and Share card), Needs attention (only when >0; max 3 + View all), Get started checklist when first-run (above Continue, self-deleting), Continue (recent notes max 5), This note (only for an open workspace note; backlinks and outgoing links max 5 each, Open full graph, Show in graph), Create (New note, From template), Workspace health collapsed (totals, orphans, index state, Quick scan, Rebuild). Empty sections disappear.
- **Designed states.** No folder, empty folder, restricted mode, note outside workspace, indexing and index error render as one calm line with at most one action. No Git/no remote/offline live in the Share card copy (spec 237). No Git vocabulary on the surface.
- **Badge.** The sidebar badge is interrupt-worthy only: share decision/conflict, failed share (offline), index error. Never unshared changes, team updates, link totals, orphans or placeholders.
- **Needs attention sources.** Share decision/conflict, failed share, index error, a setup connection blocker, and broken/ambiguous links (open the note first; orphans and placeholders never appear).
- **No feature flag (2026-12-29).** Flow Home is always available: the view and its palette commands carry no `when` gate, and there is no Beta labelling. `flow.home.enabled` remains declared only as a deprecated, ignored setting so existing `settings.json` files stay valid; no code reads it. The Skills Library likewise has no flag.
- **No cost while closed or hidden.** Command and provider registration are cheap; watchers, poll timer, and editor/index/config/git listeners are created on first view resolve. Snapshots are built on open and on change while visible. When hidden only the interrupt badge updates. `retainContextWhenHidden` stays `false` (spec 235). Polling runs only while the view is visible.
- **State and migration.** `src/services/flowHomeState.ts` holds recent notes per workspace, the focused section (`flowHome.section`) and the Get started flags. The retired `flowHome.tab` key is migrated once to its section (`note`→note, `workspace`→share, `skills`→create, `setup`→health) and cleared. Inside the panel the user scrolls; `flow.home.open` and the legacy `<view id>.focus` aliases open Home and focus the matching section.
- **Host builds a snapshot.** `src/features/home/homeSources.ts` reads live state; the pure builders `homeLeftPanelModel.ts`, `homeNoteModel.ts`, `homeWorkspaceModel.ts`, `homeSetupModel.ts`, `homeShareModel.ts` and `homeRows.ts` turn it into one plain `HomeSnapshot` (`homeSnapshot.ts`). `src/features/home/flowHomeView.ts` (provider and controller) posts it to the webview.
- **Action ids, not commands.** Each row carries an action id. The webview may send only an id that is in the host's last snapshot; the controller maps it to a command or a share action. There is no generic `runCommand` message. Messages are typed in `src/shared/payloads/homePayloads.ts`; host→webview `homeFocusSection` scrolls and opens the named section.
- **Placeholder rule in Home only.** `src/shared/placeholderLinks.ts` treats links such as `[[tbd]]`, `[[todo]]` or `[text](link)` as placeholders. Only Flow Home applies it, to count them apart from real problems. Link Guardian, the Problems panel and the graph are unchanged.
- **Bundle.** React webview in `src/webview/home-panel/`, built to `dist/home-panel.js` and `dist/home-panel.css`, each with a byte budget in `scripts/lib/bundleBudgets.js`. Legacy Skill/Setup/MiniGraph tabs are demoted out of the panel; Skills Library is its own webview panel.

### Status bar and notifications

- **One shared Flow status bar, no native items.** The status items render inside every document/panel webview's shared Flow status bar (`src/webview/shared/flowStatusbar.ts` + `components/FlowStatusbar.tsx`); no native VS Code status bar item is created, so Graph, Writing, links, words and updates never appear twice. `src/services/flowStatusState.ts` holds the plain state; `src/features/flowStatusModel.ts` turns it into text, tooltip, command and background; `src/features/flowStatusBar.ts` broadcasts a `FlowStatusbarSnapshot` over `FLOW_STATUS_UPDATE` and answers `FLOW_STATUS_REQUEST`. Warning and error set a status background tone, never a text colour alone. A new indicator publishes state there instead of creating a bar item.
- **One transient success flash.** `flashSuccess(message)` (`core/notifications.ts`) publishes to `src/core/successFlash.ts`; the broadcast snapshot carries it and the shared Flow status bar renders a green `$(check)` for 5 seconds (`SUCCESS_FLASH_MS`). A new flash replaces the current one and restarts the timer; flashes never queue. Clicking runs its command (default `flow.flow.showLog`, the Flow Output log). Green means "done and succeeded" only: never progress, warning, failure or a neutral notice. There is still no webview toast (DESIGN.md § 8.6).
- **Shared theme and mode controls.** The same component carries the theme picker and one sun/moon toggle button on every covered document/panel surface: Markdown editor, Office, PDF, spreadsheet, diagram viewer, BPMN, drawing, HTML outline, Graph and `.ofk` file editor. Host providers call `handleFlowChromeMessage` (`src/editor/flowChromeBridge.ts`) for `FLOW_STATUS_REQUEST`, theme-key `UPDATE_SETTING` and allow-listed `RUN_HOST_COMMAND`; the editor uses its router plugin (`flowChromeHandler.ts`). Settings, Skills Library and Flow Home keep their own chrome, and the embedded OpenFlowKit canvas keeps its third-party top bar.

### Link health

- **One store.** `LinkHealthStore` (`src/features/flow/linkGuardian/linkHealthStore.ts`) feeds Home, the Problems-panel diagnostics (source "Flow links") and the Markdown quick fixes, so they cannot disagree. A fix is a single-line edit computed from the document's current text; the file is saved only when it had no other unsaved changes. The Explorer folder scope applies to Home only. The same store feeds Properties → Issues: `linkHealthDocumentFeed.ts` sends each open Flow editor its own issues as `LINK_HEALTH_DOCUMENT_REPORT` on every change and when the webview becomes ready.
- **Entry point.** The Graph status item with link problems runs `flow.linkHealth.showIssues`: in the active Flow editor it posts `OPEN_PROPERTIES_TAB { tab: "issues" }`; with no Flow editor it opens Home on the attention section.

### Webview → host commands

The editor webview runs a VS Code command only through `RUN_HOST_COMMAND { command, args? }` (`webview/core/hostCommands.ts` → `editor/handlers/hostCommandHandler.ts`). The host runs ids on `HOST_COMMAND_ALLOW_LIST` (`shared/payloads/hostCommandPayloads.ts`) with plain scalar args, and logs and ignores anything else. A new id goes on the list only if it is safe to run without confirmation. The Properties → Issues empty state uses it for "Open Link health" (`flow.fixBrokenLinks`).

### Menus

Flow items in the Explorer and the editor title sit under one "Flow" submenu. Every user-facing command is under the Flow category with a verb-first sentence-case title; internal commands are hidden from the palette. Command ids and setting keys never change.

## Enforcement

- `src/__tests__/architecture/flowHomeContributions.test.ts` (container, single view, commands, aliases, menus, submenus, walkthrough, keybinding, flag decoupling, walkthrough files shipped in the .vsix).
- Jest tests for each Home model under `src/__tests__/features/home/`; `flowHome.test.ts` proves lazy listener/poll registration and legacy tab migration; the Playwright home-panel harness and visual specs cover the one-column panel, keyboard navigation and states.
- `src/__tests__/features/flowStatusModel.test.ts` and `flowStatusBar.test.ts` (ids, order, backgrounds, snapshot broadcasts, no native items).
- `src/__tests__/architecture/webviewSurfaceChrome.test.ts` (every build entry classified; covered surfaces init theme, mount the shared status bar and route the host bridge).
- `src/__tests__/features/flow/linkGuardian/linkHealth*.test.ts` (Home, fixes, diagnostics, entry points).
- `src/__tests__/editor/handlers/hostCommandHandler.test.ts` (allow-list accept/reject).
- `lint:command-registration`, `lint:message-contracts`, `lint:arch`; `verify-build.js` checks the bundle budgets.

## Why

The graph, presentation and settings were only reachable by recognising an icon, eight status bar items competed for space, and "Fix broken links" listed problems without fixing them. Six tree views gave a column of headings, no room for explanation and no theming, and the badge counted every workspace issue so it was rarely zero. One themed Home webview shows what the open note needs first, groups workspace and setup items by task, and keeps Home, diagnostics and fixes consistent through one link-health store. Spec 246 collapsed the four tabs into one scrolling column so Share, attention, recents and the open note sit in one calm order, moved Skills into its own surface, and made the badge interrupt-only.

## Consequences

- A new section or row is a builder change plus an action id, not a new view; Home gets a fixed budget for its React bundle.
- A new status indicator extends the state in `flowStatusState.ts` and the model, not a second status bar; a new webview surface must mount the shared Flow status bar/theme control and be classified in `webviewSurfaceChrome.test.ts`.
- The badge cannot be set before the webview view resolves; the `*.focus` aliases keep keybindings and links working and are removed only with a notice.
- Flow Home and the Skills Library are always available; `flow.home.enabled` is deprecated and ignored, kept only for settings compatibility.
- Deferred: New note from template picker beyond two templates, Linked work, Pinned and Hubs, drag to insert, drop to convert.

## Alternatives rejected

- Keep the tree views and add a welcome view: no per-note content, no theming.
- A generic `runCommand` message from the webview: any compromised page script could run any command.
- Apply the placeholder rule in the link-health store: it would hide real problems from the Problems panel and quick fixes.
- A four-tab sidebar with Skills and Setup tabs: puts settings/plumbing beside daily work; Skills Library is its own panel and settings/health collapse.
- A badge counting unshared changes or team updates: noisy; only decisions, failed shares and index errors interrupt.
