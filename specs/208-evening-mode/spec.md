# Feature Specification: evening-mode

**Spec**: `208-evening-mode`
**Mockup**: `specs/208-evening-mode/mockup.html`
**Created**: 2026-12-22
**Status**: Implemented (2026-12-22)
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

- **Goal**: Flow gains a three-mode theme system — Daylight, Evening, Night —
  chosen by `flow.theme` (`"light"` | `"evening"` | `"dark"`). Evening is a
  composition, not a new palette: the UI chrome is dark everywhere and the
  editable content area is light. In this change the light-content surfaces
  are the Markdown editor's paper card (including the blocks embedded in it)
  and the Excalidraw drawing widget. Floating overlays follow their origin:
  a menu opened from light content is light, a menu opened from dark chrome
  (side panel, toolbar, dialog) stays dark.
- **Scope**: (1) a shared mode model with a pure mode → chrome/content
  mapping; (2) `flow.theme` gains `"evening"` across the settings registry,
  the generated schema, the Settings → Editor select and the legacy
  `themeOverride` wire field; (3) host first-paint HTML and the
  `FLOW_THEME_UPDATE` broadcast carry the mode; (4) a scope-aware theme
  runtime in the webview: root chrome scope plus `data-flow-content` content
  scopes; (5) origin-scoped floating overlays; (6) scope-aware imperative
  colour consumers (Mermaid config, OFK embed render, emoji picker); (7) the
  drawing panel renders the Excalidraw widget with the content theme; (8) the
  shared status bar's mode button cycles the three modes with an icon per
  mode; (9) an ADR and the design/settings docs.
- **Assumptions / exclusions**: No new palettes, tokens or generated preset
  files. Every preset already defines a light and a dark palette
  (`src/shared/flowThemePresets.ts`); Evening uses the active preset's dark
  palette for chrome and its light palette for content. Existing stored
  `light`/`dark` values keep working; no migration. Every other surface
  (spreadsheet, BPMN/DMN/Form modelers, PDF, Office, diagram viewer, HTML
  outline, `.ofk` file editor, graph, Settings, Skills Library, Flow Home) is
  chrome in Evening and stays dark; promoting any of them is follow-up work.
  Dialogs, toasts, the find bar, the command palette and Presentation Mode are
  chrome. The legacy `themeOverride` setting and the `themeOverride` wire
  field keep their names (ADR 0004).
- **Confirmed paraphrase** (owner, 2026-12-22): (1) Evening's light content is
  the Markdown paper (including embedded blocks) and the Excalidraw drawing
  widget; all other panels stay dark until deliberately scoped later.
  (2) Modes are stored as `light`/`evening`/`dark` in `flow.theme` and
  labelled Daylight / Evening / Night; existing values need no migration.
  (3) The existing single status-bar button cycles Light → Evening → Dark
  with an icon per mode and a clear next-mode label; the popover stays the
  preset picker.

## Approaches considered

- **Three-state `flow.theme` with derived chrome/content themes (chosen).**
  One setting, three named modes, one pure mapping to the existing two-state
  `data-theme` per scope. Reuses every existing palette and CSS rule; the
  nested light scope rides the token architecture's existing
  `[data-theme]`-element resolution.
- **Separate UI-theme and content-theme settings** (four combinations).
  Rejected: more settings and UI concepts than the three named modes the
  owner asked for; nobody requested light UI with dark content.
- **Evening as an eleventh preset.** Rejected: presets are palette families
  with a light and dark mode each; an Evening preset would need ten new
  generated files and breaks "no new themes".
- **CSS-only content overrides keyed on a root mode attribute** (for example
  `[data-flow-mode="evening"] .editor-paper { … }` re-declaring light tokens).
  Rejected: duplicates the entire light token layer, per preset, outside the
  generated files; drifts from `src/shared/flowThemePresets.ts`.
- **Mounting overlays inside the content container instead of `document.body`
  so they inherit naturally.** Rejected: the overlay stack relies on
  `position: fixed` and the Popover API from `document.body`, and
  `.editor-surface` clips overflow; moving mounts changes stacking and
  clipping for every surface. Copying two attributes onto the overlay at open
  time is the smaller, safer change.
- **Chosen**: three-state mode + nested `data-theme` scopes + origin-copied
  overlay scopes. Outside Evening the copy is a no-op (root and content
  themes are equal in Daylight and Night), so Daylight and Night cannot
  regress from the overlay work.

## Problem

Flow has exactly two theme modes, Light and Dark, applied as a single
`data-theme` scope per webview (`src/webview/shared/flowTheme.ts`). Users
who write in the evening want the surrounding UI dark while the document
they are editing stays a light page — today that combination does not exist,
and picking Dark makes the editable content dark too. Two structural facts
make "just add a setting" insufficient: every floating overlay is appended to
`document.body` and reads root tokens, so menus opened from the document
would stay dark; and several renderers compute colours in TypeScript from
the root element's computed style, so embedded diagrams and pickers would
render dark inside a light paper.

## User scenarios

- As a writer in the evening, I cycle the status-bar mode button to Evening,
  so the toolbar, title bar, side panels and status bar go dark while my
  document stays a light paper page.
- As a writer in Evening, I right-click a table or open the slash menu inside
  my document, so that menu is light like the page it serves; when I open the
  category chooser from the properties side panel, it is dark like the panel.
- As a writer in Evening with the Nordic Paper palette, my paper uses
  Nordic Paper's light palette while the chrome uses Nordic Paper's dark
  palette; switching preset recolours both live.
- As a diagram author in Evening, I open a drawing from my note, so the
  panel header and buttons are dark but the Excalidraw canvas and its own
  toolbars are light.
- As a user who never touches the setting, nothing changes: Daylight is the
  default, my stored `light` or `dark` value still applies, and the status
  bar's cycle starts from my current mode.

## Requirements

- **FR-001**: `flow.theme` accepts `"light" | "evening" | "dark"` (labels
  Daylight / Evening / Night) in the settings registry, the generated
  `package.json` schema, the Settings → Editor select and the legacy
  `themeOverride` wire field; unknown or missing values still resolve to
  Daylight, and previously stored `light`/`dark` values behave exactly as
  before.
- **FR-002**: One shared pure mapping derives, from the mode, a chrome theme
  and a content theme (`light`→(light, light), `evening`→(dark, light),
  `dark`→(dark, dark)). The webview root renders the chrome theme (existing
  `data-theme`), and the two content surfaces — the Markdown `.editor-paper`
  and the drawing panel's canvas container — render the content theme through
  a `data-flow-content` scope that carries both `data-theme` and
  `data-theme-preset`. First-paint HTML carries the resolved mode so an
  Evening paper never flashes dark.
- **FR-003**: The shared status bar's single mode button cycles
  Light → Evening → Dark → Light with a distinct icon per mode and an
  accessible "Switch to …" label, applies immediately in the webview and
  persists through the existing `UPDATE_SETTING` (`flow.theme`) path; the
  host broadcasts `FLOW_THEME_UPDATE` `{ theme, preset }` with the mode, and
  every registered webview follows it live (preset switches keep the mode).
  The graph panel stays locked to dark as today.
- **FR-004**: In Evening, everything inside the paper renders with the
  preset's light palette through existing token CSS, including embedded code
  blocks, tables, alerts and drawing previews; imperatively coloured
  consumers resolve their palette from their scope element, not the root:
  the Mermaid config builder, the OFK embed render request and the emoji
  picker. In the drawing panel, the Excalidraw widget receives the content
  theme through its existing `theme` prop while the `PanelShell` chrome
  stays dark.
- **FR-005**: Floating overlays adopt the theme of their origin at open
  time: `showFloating` copies `data-theme`/`data-theme-preset` from the
  anchor element; point-anchored context menus receive the invoking element
  (the context-menu event target) as their origin; overlays appended to
  `document.body` without `showFloating` (suggestion list, emoji and icon
  pickers, link popover/tooltip, block selection bar) copy from their
  trigger or the editor root. Submenus inherit their parent menu's scope.
  Dialogs, toasts, the find bar and the command palette remain chrome.
- **FR-006**: Daylight and Night render pixel-identically to today: the
  overlay scope copy is a no-op when the root and content themes are equal,
  and no existing token, preset file or theme CSS rule changes value.
- **FR-007**: The decision is recorded in a new ADR (three-mode system,
  content-scope and overlay-origin rules) that supersedes the two-mode rule
  in ADR 0004, and the design docs, settings reference, editor docs and
  README describe the three modes.

## Clarifications

- The Evening status-bar icon is the Phosphor duotone `sun-horizon` (a
  sunset); Daylight keeps `sun` and Night keeps `moon`
  (`src/webview/shared/flowStatusbar.ts:50`). The icon shows the current mode;
  the label names the mode the click will switch to.
- The status-bar preset picker previews the active preset's chrome-side
  palette in Evening (the dark swatches), because the picker itself opens
  from the dark status bar.
- `flow.homePanelTheme` (VS Code-following Flow Home) is untouched: a Home
  panel set to `flow` is dark chrome in Evening; one set to `vscode` keeps
  following VS Code.
- Presentation Mode keeps its own page theming and is unaffected.
- The `themeOverride` field of `SETTINGS_UPDATE` keeps its wire name and now
  carries the mode (ADR 0004's wire-name rule).

## Acceptance criteria

- **AC-001** (FR-001): The settings registry, the generated schema and the
  Settings page offer and persist all three modes; parity tests pass
  (`npm run lint:arch` settings-registry parity, Jest registry suite).
- **AC-002** (FR-002): A Playwright Evening case proves the editor body and
  sidebar resolve dark tokens while `.editor-paper` resolves the active
  preset's light tokens (checked on the `flow` preset and one curated
  preset), with no dark flash on first paint.
- **AC-003** (FR-004): In the Evening editor, an embedded Mermaid block, a
  fenced code block and a table render with light-theme colours (Playwright
  themes spec plus the matched Mermaid e2e in Evening).
- **AC-004** (FR-005): In Evening, the category chooser opened from the
  document meta chip renders light and the same chooser opened from the
  properties side panel renders dark (Playwright); Jest proves
  `applyThemeScope`, the `showFloating` copy and `openContextMenu` origin
  handling.
- **AC-005** (FR-003): The status-bar mode button cycles the three modes,
  updates its icon/label, and persists each mode through `UPDATE_SETTING`
  (Jest + Playwright); a live preset switch keeps the mode and recolours both
  scopes.
- **AC-006** (FR-004): In the Evening drawing panel, the PanelShell chrome
  resolves dark tokens and the Excalidraw widget is light (Playwright harness
  page or visual capture).
- **AC-007** (FR-006): The existing light/dark theme suites, the full visual
  suite and the touched E2E specs pass unchanged (no baseline churn outside
  Evening additions).
- **AC-008** (FR-007): The new ADR passes `npm run lint:adr-catalog` with a
  regenerated index/catalog, and the design docs, settings reference, editor
  docs and README describe the three modes (`npm run lint:docs` green).

## Frame requirements

Mockup: `specs/208-evening-mode/mockup.html` (frames extracted to
`specs/208-evening-mode/acceptance/evening-mode.frames.json`).

### evening-controls — Three-mode status-bar control and Settings row

- Three-mode cycle and Settings mode row
- Switch to Evening mode
- Switch to Night mode
- Mode

### evening-editor — Evening editor with light paper in dark chrome

- Dark chrome around a light paper card
- Theme: Flow
- Payments onboarding

## Out of scope

- Light content for any panel other than the Markdown paper and the
  drawing panel (spreadsheet, BPMN/DMN/Form, PDF, Office, diagram viewer,
  HTML outline, `.ofk` editor) — each needs its own third-party theming work
  (for example `src/webview/bpmn-panel/bpmn-dark.css:9` and
  `src/webview/spreadsheet-panel/spreadsheet-panel.css:86` use root-anchored
  descendant selectors that a nested light scope would not undo).
- New palettes, tokens, preset files or theme CSS values; content-theme
  configuration beyond the three modes; auto/time-of-day switching;
  following the VS Code theme; Presentation Mode theming; retiring
  `flow.homePanelTheme`.

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?` —
  pure mapping in shared Jest; DOM scoping in webview Jest (jsdom); surface
  behaviour in Playwright and matched E2E; visual captures for Evening
  frames.
- Proof: AC-001 Jest `src/__tests__/config/settingsRegistry.test.ts` and
  theme-setting tests; AC-002/AC-003/AC-004/AC-005
  `npx playwright test src/__tests__/playwright/themes.spec.ts`; AC-006 the
  drawing-panel harness capture; AC-007 `npm run test:visual` plus the
  matched E2E run for the editor surface; AC-008 `npm run lint:adr-catalog`
  and `npm run lint:docs`.
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `src/shared/flowThemeHtml.ts` | Mode union, narrow helper, chrome/content mapping, first-paint attrs |
| `src/webview/shared/flowTheme.ts` | `applyFlowMode`, content-scope marking, origin copy, scope-aware getters |
| `src/config/themeSetting.ts` | `ThemeMode` widens to three modes |
| `src/config/settingsRegistry.ts` | `flow.theme` enum, labels, description |
| `src/shared/messageTypes.ts` | `FLOW_THEME_UPDATE` payload carries the mode |
| `src/services/flowThemeBroadcaster.ts` | Broadcasts the mode |
| `src/editor/flowChromeBridge.ts` | Persists `evening` from `UPDATE_SETTING` |
| `src/editor/webviewSettingsSync.ts` | `themeOverride` wire field carries the mode |
| `src/webview/webviewSettings.ts` | Applies the mode from the settings push |
| `src/webview/settings/pages/editorPage.ts` | Three-option mode select |
| `src/webview/shared/flowStatusbar.ts` | Cycle button, icons, labels, picker preview |
| `scripts/generate-phosphor-chrome-icons.js` | Adds the `sun-horizon` icon (generated file follows) |
| `src/webview/utils/editorMeta.ts` | Marks `.editor-paper` as a content scope |
| `src/webview/excalidraw-panel/ExcalidrawApp.tsx` | Content-theme prop for Excalidraw; canvas scope |
| `src/webview/core/uiDomOverlays.ts` | `showFloating` copies the anchor's theme scope |
| `src/webview/core/uiDomContextMenu.ts` | Optional `origin` on point-anchored menus |
| `src/webview/extensions/mermaidTheme.ts` | Scope-aware Mermaid config |
| `src/webview/extensions/ofkRenderClient.ts` | Theme resolved from the embed's scope |
| `src/webview/features/emojiPicker.ts` | Scope-aware picker colours |
| Overlay call sites in `src/webview/features/`, `src/webview/utils/`, `src/webview/components/` | Pass origins for point-anchored and body-appended overlays |
| Docs: new ADR, `harness/docs/DESIGN.md`, `docs/site/**`, `README.md`, `AGENTS.md` settled-decision row | Decision record and user docs |
