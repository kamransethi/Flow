---
id: "0013"
title: "Editor commands and chrome"
status: active
date: "2026-10-20"
---

# ADR 0013 — Editor commands and chrome

## Rule

Define an editor action once in `src/webview/core/editorCommands.ts` and reference it by id from every surface: the toolbar, selection bar, block menu, block handle, context menus, Command Palette and the ⋯ app menu. Do not copy an action body into a surface file or type a shortcut string in a surface; surfaces keep only their own layout (icons, groups, titles, submenus, separators, danger styling from `meta.danger`). Editor chrome is built from this registry and the shared components (ADR 0006).

### Registry and metadata

- **Pure metadata** (`src/shared/editorCommandMeta.ts`, so the host can generate Command Palette contributions): `EDITOR_COMMAND_META`, `EDITOR_COMMAND_IDS`, `EditorCommandId`, group order and labels, `getCommandMeta`, `listEditorCommands`, `formatShortcutForPlatform`. Fields: `id`, `label`, `description?`, `group`, `keywords`, `icon`, `shortcut?`, `surfaces`, `contexts?`, `danger?`, `requires?`, `disabledReason?`.
- **Implementations** (`src/webview/core/editorCommands.ts`): `EditorCommand` is metadata plus `id`, `isEnabled?(editor)`, `isActive?(editor)` and `run(editor, args?: { range? })`. `registerEditorCommand({ id, run, isEnabled?, isActive? })` takes no label and throws outside production when the id has no metadata entry or a literal `label` differs from the metadata; in a production bundle it reports through `WEBVIEW_LOG` and skips the command. Unknown ids at run time are reported the same way, not through `console`. The module re-exports the metadata API, plus `formatShortcut`, `commandLabel`, `commandIcon` and `commandShortcutLabel`.
- **`icon`** is a codicon name or a gap icon name (`webview/icons/gapIcons.ts`); render it with `Icon` / `createIcon`. No other icon set in chrome.
- **`group`** is one of the block-menu groups in order: `text`, `lists`, `media`, `diagrams`, `data`, `references`, `integrations`, `advanced`; or a surface group: `turnInto`, `format`, `table`, `image`, `block`, `ai`, `export`, `file`, `view`, `app`. `COMMAND_GROUP_ORDER` and `COMMAND_GROUP_LABELS` hold the order and sentence-case headings.
- **`surfaces`** is any of `toolbar`, `selection`, `blockMenu`, `slash`, `blockHandle`, `context`, `palette`, `more`. The block menu is one catalogue: `/`, the `+` handle and Insert ▾ all list `blockMenu` (and `slash` for the trigger). `contexts` (`text`, `table`, `image`, `any`) says which selection kind the command applies to; omitted means any.
- **`shortcut`** is structured (`{ mod?, shift?, alt?, key }`). Format with `commandShortcutLabel(id)` or `formatShortcut(shortcut)`: `⌘⇧C` on macOS, `Ctrl+Shift+C` elsewhere; modifiers always in order mod, shift, alt.
- **Labels** are sentence case; text blocks use nouns ("Heading 1", "Quote", "Divider"), everything else verb-first ("Insert table", "Open graph"). No emoji. Labels are unique within a surface.
- **`requires?: "aiText" | "aiVision"`** marks a command that needs the editor's own AI. Listings and every surface skip it while that provider is Disabled (ADR 0016). The Command Palette generator adds the matching context key to the `when` clause. `disabledReason?` is the tooltip text a surface shows when `isEnabled` returns false ("Select some text first"); surfaces read it from metadata instead of keeping their own table.
- **`args.range`** is the slash-menu trigger range; `run` deletes it first, so one body serves slash menu and toolbar.
- **Separate ids by surface.** Behaviour that differs on purpose gets separate ids (and therefore separate `surfaces`); merging them is a product decision. The set/insert variant carries `blockMenu`/`slash`/`palette`; the toggle variant (group `turnInto`) carries `toolbar`/`selection`/`blockHandle`.

| Action | Slash menu / block menu | Toolbar / selection | Ids |
|---|---|---|---|
| Table | inserts 3x3 | opens a size dialog | `table.insertDefault`, `table.openDialog` |
| Image | workspace search | host file picker | `image.workspaceSearch`, `image.hostPicker` |
| Heading | `setHeading` at the slash range | `toggleHeading` | `heading.set1-3`, `heading.toggle1-5` |
| Block quote | `setBlockquote` | `toggleBlockquote` | `blockquote.set`, `blockquote.toggle` |
| Alerts | inserts `> [!KIND]` markdown | `toggleAlert(kind)` | `callout.*`, `alert.toggle*` |
| Code block | plain `setCodeBlock` | normalises selection to one block | `codeBlock.insertPlain`, `codeBlock.<lang>` |

Lists (`list.bullet`, `list.ordered`, `list.task`) are shared by both surfaces.

### Ownership and registration

- Editor-only commands live in `src/webview/core/builtinCommands.ts`. Commands needing `features/` code register from their owner module, because `core/` must not import `features/`: `table.openDialog`, `image.hostPicker`, `image.workspaceSearch`, `file.link`, `emoji.insert`, `panels.openDialog`, `search.open`.
- Block commands (`block.duplicate`, `block.delete`, `block.copyLink`) and `resolveCurrentBlock` live in `src/webview/core/blockCommands.ts`. Ask AI (`selection.askAi`, `block.askAi`) lives in `src/webview/features/aiRefineUI.ts`. `export.git` lives in `src/webview/features/gitSync/gitSyncToolbar.ts`. `app.about` lives in `src/webview/features/aboutDialog.ts`.
- `src/webview/core/appCommands.ts` holds `file.openAsText` (Open as text), `file.copyLink` (Copy link to this file), `file.copyLinkAndOpen` (Copy link and open in browser, long press on Copy link), `view.present` (Start presentation), `view.toggleProperties` (Properties, `isActive` while the panel is open), `app.showInGraph` (Show in graph) and `app.settings` (Settings). It only posts host messages (`postTypedMessage`) or emits extension events, so it stays in `core/` and is loaded from the feature barrel `webview/features/index.ts`.
- Not editor actions, so left as plain surface code: Save and Export, Git sync, the AI quick-prompt list, Escape-to-collapse, the save shortcut, bold/italic/underline key interception.

### Listing, search and surface recipes

`listEditorCommands({ surface, context?, group?, query? })` returns `EditorCommandMeta[]` in group order, then registry order (metadata table array order). With a `query`, every whitespace-separated word must match the label, keywords or description; ranking is exact label > label prefix > word prefix > substring > keyword > description > skipped-letter, best score first, ties by group then registry order. Surfaces render the returned metadata and call `runEditorCommand(meta.id, editor, { range })`.

- **Toolbar** (`webview/toolbar/`): a curated subset in six groups (File, Text style, Format, Lists, Insert, Ask AI) with per-item overflow. Toolbar ids are picked by hand in `toolbarGroups.ts` and selection-bar items in `selectionBarItems.ts`; `commandButton` and `commandEntry` take label, icon and shortcut from metadata, and a test fails if a toolbar file types the label of a registered command. Never type a shortcut string. Features no longer contribute toolbar groups; a feature that needs a toolbar entry registers a command and the toolbar lists it.
- **Selection bar** (`src/webview/toolbar/`, mounted by the TipTap BubbleMenu, `selectionBarMode(editor)`): contextual, not a copy of the toolbar. Text selections show formatting, Ask AI and Copy as Markdown; a cell selection shows Row, Column and Sort; a selected image shows Size, Rename, Replace, Reveal, Ask AI and Delete. A collapsed cursor shows nothing. "Show selection toolbar" still turns it off.
- **Block menu** (`core/blockMenu.ts`, `blockMenuModel.ts`, `uiDomBlockMenu.ts`): one searchable catalogue from `listEditorCommands({ surface: "blockMenu", query })`, grouped with `COMMAND_GROUP_LABELS`. The toolbar's Insert ▾, the `+` margin handle and the `/` slash menu open it. The grip on the margin handle (`extensions/blockHandle.ts`, wrapping `@tiptap/extension-drag-handle`) drags the block, and a click opens its option menu: Turn into (commands with surface `blockHandle`, groups `text`, `turnInto`, `lists`), then `block.duplicate`, `block.copyLink`, `block.askAi`, `block.delete`. Select the block (or put the cursor in it) before running a `block.*` command: they act on the top-level block holding the selection (`resolveCurrentBlock`).
- **Command Palette and context menus** (`core/uiDomContextMenu.ts`): palette contributions come from `listEditorCommands({ surface: "palette" })` on the host; `npm run generate:command-palette` writes them into `package.json` and `package.nls.json`.
- **⋯ app menu**: `AuxMoreMenu` (`components/AuxToolbar.tsx`) lists `listEditorCommands({ surface: "more" })` in registry order (Show in graph | Theme | Settings, About) and adds the Theme radios. The menu appends "…" to commands that open an input dialog; registry labels never carry it.

### Chrome

- **Toolbar layout.** Left to right: File (Save, Save to Git, Export ▾) | Undo, Redo | Paragraph ▾ | Format | Blocks | Insert | Ask AI ▾ (only while text AI is on) | », then the right cluster: Open as text, Copy link, Present, the Properties toggle and ⋯. Every item is icon-only except Paragraph ▾, Insert ▾ and Ask AI ▾. Save is an icon button: pressed styling while there are unsaved changes, disabled with the reason "No unsaved changes" otherwise. Save to Git is its own icon button next to it, always enabled; it runs `export.git` and opens the Save to Git dialog. A 600 ms press on Copy link runs `file.copyLinkAndOpen`; the click after a long press does not copy again. Present and Properties (`view.toggleProperties`, pressed while the panel is open) are icon-only.
- **Per-item overflow.** Each toolbar item has a `hideRank` (1 hides first, `null` never hides) and an optional `labelRank`. When space runs out, labels drop first (Ask AI, then Insert ▾), then items hide one at a time by rank: 1 Present, 2 Export ▾, 3 Open as text, 4 Copy link, 5 Redo, 6 Code block, 7 Quote, 8 Task list, 9 Ask AI ▾, 10 Table ▾ (outside a table), 11 Image, 12 Strikethrough, 13 Underline, 14 Inline code, 15 Highlight, 16 Colour ▾, 17 Undo, 18 Save to Git, 19 Insert ▾. An item comes back only when 8 px more than its width is free. Widths come from a static probe, measured on mount, after fonts load, on theme change and when AI turns on or off. Never hidden: Save, Paragraph ▾, Bold, Italic, Link, Bullet list, Numbered list, the Properties toggle, » and ⋯; Table ▾ joins this set while the cursor is in a table.
- **» and ⋯ are different menus.** » appears only when something is hidden and lists the hidden items by group, with labels and shortcuts; its popups anchor to ». ⋯ is the app menu and never changes with width.
- **Inspector / Properties.** The right-hand panel (`features/inspector/`, host `core/inspectorHost.ts`) is built on `SidePanel` and `Tabs`, with tabs registered through `registerInspectorTab` (`core/inspectorTabs.ts`): Outline, Properties (frontmatter, with History nested), Links (backlinks and outgoing), Issues (audit and broken links) and Ask AI. Find stays a floating bar (`features/searchOverlay.ts`). The host opens a tab with `OPEN_PROPERTIES_TAB { tab, runAudit? }` (`features/openPropertiesTab.ts`); `core/auditTrigger.ts` starts the document audit from outside the Issues tab. In every user-facing string the panel is called **Properties** and its front-matter tab **Front matter**; code keeps the `inspector` names (`features/inspector/`, `core/inspectorHost.ts`, `registerInspectorTab`, `.inspector` class, `properties` tab id). Inspector CSS (`shared/ui/inspector.css`) sits in `@layer ui` like every shared stylesheet (ADR 0004).
- **Settings** keep their 10 pages and add a search box, titled sections, deep links (`openSettingsPanel(context, { page, anchor })`, `src/shared/settingsPages.ts`), a "Modified in Workspace" badge with a reset, and a "More settings" list that opens the native VS Code Settings for options that live only there.
- **Block properties card and code-block toolbar.** The floating card (`extensions/blockPropertiesCard.ts`, rules in `blockPropertiesModel.ts`) is callout-only and sits at the top-right of the callout holding the cursor; it hides while typing, while the selection bar shows and on Escape. Alt+Enter or the callout's ⋯ button open it. Callout actions: Type, Remove callout. A code block has its own toolbar instead: Language select, Wrap (the global `codeBlockWrap`), Copy, Turn into paragraph; Alt+Enter focuses the language select. Type and Language only edit `language` and `alertType`, so Markdown is otherwise unchanged. The last action unwraps, never deletes: the callout's blocks stay, each code line becomes a paragraph; it is the same transform as `alert.remove` / `codeBlock.remove` (`core/blockUnwrap.ts`) and is not danger style.
- **About** (`features/aboutDialog.ts`, command `app.about`) lists TipTap, Mermaid, highlight.js and lowlight with the versions `scripts/build-webview.js` reads from `node_modules` and injects as `__FLOW_DEPS__` (`utils/buildInfo.ts`).
- **Replace** opens with ⌥⌘F on macOS and Ctrl+H on Windows and Linux, as in VS Code (`isReplaceShortcut` in `features/searchOverlay.ts`).

## Enforcement

`src/__tests__/core/editorCommands.test.ts` fails when an id has no registered owner, a registration carries a label literal or lacks metadata, or a duplicated command body returns to a surface file. `src/__tests__/shared/editorCommandMeta.test.ts` checks completeness, label uniqueness per surface, sentence case, no emoji, that every icon exists, and that icons are shared only between variants of one action. `registerEditorCommand` throws in development when an id has no metadata or its label differs from the metadata. `npm run generate:command-palette` and `lint:arch` (`command-palette-parity`) fail when palette commands drift. Jest suites under `src/__tests__/webview/toolbar`, `blockMenu`, `inspector` and `contextMenu`; Playwright `block-menu.spec.ts`, `toc-pane-tree.spec.ts` and `settings.spec.ts`; E2E `01-toolbar`, `22-selection-toolbar` and `19-toc-pane`.

## Why

Link, mermaid, HTML comment, table of contents and copy-as-markdown each had two to four copies, and the same action had a different label, icon and shortcut in the toolbar, bubble menu, slash menu and context menus, so a fix in one surfaced missed the others. A single registry keyed by typed id makes the id list the index of editor actions, and one metadata table gives every surface the same labels, icons, shortcuts and search. A single right-hand panel host replaces four side panels each owning a different corner of the screen, so a change in one place appears everywhere.

## Consequences

- A new editor action is one registry entry with metadata; it shows up on each surface listed in its `surfaces`, and surfaces differ only in layout.
- The toolbar is a curated six-group subset with per-item overflow; width and label visibility adapt by `hideRank` and `labelRank`, while » lists hidden items and ⋯ stays fixed.
- Deferred: an `includePage.insert` command. The Replace shortcut shipped separately.
