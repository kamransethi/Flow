# Implementation Plan: evening-mode

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-22

This plan is written for an implementing agent that knows TypeScript, CSS and
VS Code webviews but has not read this repository. Every factual claim below
was verified against the code on 2026-12-22 (section 1). Work through
[tasks.md](tasks.md) in order; do not redesign settled parts.

## 0. How to run this work

- Work in a feature worktree: `npm run feature:start -- evening-mode`, and
  finish with `npm run gate` then `npm run feature:finish --spec specs/208-evening-mode`.
  Read `AGENTS.md` first; it is the standing rulebook (STOP list, invariants,
  gate). Recipe lookups live in `harness/docs/RECIPES.md`; the design contract
  lives in `harness/docs/DESIGN.md`.
- This change touches `src/shared/` and message payload contracts, so the
  mandatory `flow-review` runs after focused checks and before the gate.
- Repo invariants that bite here: no `as any`, no `@ts-ignore`; every colour
  from tokens (no hex outside token files); generated files change only
  through their generators (`npm run generate:settings-schema`,
  `npm run generate:phosphor-icons`, `npm run generate:adr-catalog`); files
  stay under 800 lines; sends use `postTypedMessage`/`postToWebview`;
  host logs through `src/core/logger.ts`; changed files carry no BOM and no
  U+FFFD (`lint:encoding`).
- Status-bar and Settings-page UI are production UI: run
  `npm run mockup:new -- evening-mode --html <mockup.html>` before building
  them so the frames and checklist land in this spec's `acceptance/` folder,
  and complete each row with `npm run acceptance:verify -- <file>` after
  implementation.
- If the Playwright smoke level fails with `ERR_CONNECTION_REFUSED`, retry
  with `FLOW_PW_PORT=4399` (recorded precedent in `harness/state/STATE.md`).
- Update the tasks in [tasks.md](tasks.md) as checks pass; set the spec
  status to `In progress` → `In validation` → `Implemented (YYYY-MM-DD)` only
  when every task is checked and the gate is green. Record one row in
  `harness/state/HARNESS-FEEDBACK.md` before the final commit. <!-- lint-docs-ignore -->

## 1. Verified context — what is true today

| Claim | Evidence |
| --- | --- |
| `flow.theme` is a two-state setting; logic in one module | `src/config/themeSetting.ts:6` |
| Settings registry declares the two-value enum | `src/config/settingsRegistry.ts:86` |
| Effective theme resolution reads `theme`, then legacy `themeOverride`, else light | `src/config/extensionConfig.ts:199` |
| Legacy migration copies only light/dark values | `src/config/themeMigration.ts:17` |
| Host pushes the effective theme/preset to all webviews on config change | `src/features/activation/flowTheme.ts:18` |
| Broadcast message payload is `{ theme, preset }` | `src/services/flowThemeBroadcaster.ts:40` |
| `FLOW_THEME_UPDATE` payload type is `"light" \| "dark"` | `src/shared/messageTypes.ts:800` |
| The settings push keeps the legacy wire name `themeOverride` | `src/shared/payloads/settingsPayloads.ts:14` |
| The editor builds that settings push from the effective theme | `src/editor/webviewSettingsSync.ts:35` |
| First-paint attributes come from two shared helpers | `src/shared/flowThemeHtml.ts:15` |
| Body attributes come from the sibling helper | `src/shared/flowThemeHtml.ts:24` |
| The webview applies theme+preset on `<html>` and `<body>` | `src/webview/shared/flowTheme.ts:36` |
| Webview init follows host broadcasts | `src/webview/shared/flowTheme.ts:117` |
| Theme getters read only the document root | `src/webview/shared/flowTheme.ts:24` |
| Light tokens scope to `:root, [data-theme="light"]` | `src/webview/shared/themes/flow-light.css:10` |
| Dark tokens scope to `[data-theme="dark"]` on any element | `src/webview/shared/themes/flow-dark.css:9` |
| Curated preset files scope both attrs on one element | `src/webview/shared/themes/theme-nordic-paper.css:6` |
| Derived component tokens re-declare on each `[data-theme]` element | `src/webview/shared/tokens/components.css:11` |
| Derived scale tokens do the same | `src/webview/shared/tokens/scales.css:122` |
| Code-block palette is `[data-theme]`-scoped | `src/webview/shared/themes/code.css:9` |
| The paper card style is token-driven | `src/webview/editorChrome.css:43` |
| The paper element is created imperatively around the editor root | `src/webview/utils/editorMeta.ts:79` |
| `showFloating` appends overlays to `document.body` | `src/webview/core/uiDomOverlays.ts:165` |
| Point-anchored context menus take `{x, y}` with no origin element | `src/webview/core/uiDomContextMenu.ts:503` |
| The category chooser is portaled and floated | `src/webview/utils/categoryStyles.ts:101` |
| The slash/mention suggestion list is appended to body | `src/webview/components/SuggestionList.ts:53` |
| The emoji picker is appended to body and reads body computed style | `src/webview/features/emojiPicker.ts:157` |
| The emoji picker's palette helper also reads body computed style | `src/webview/features/emojiPicker.ts:31` |
| The icon picker is appended to body | `src/webview/utils/iconPicker.ts:770` |
| The block selection bar is appended to body | `src/webview/extensions/blockSelection.ts:407` |
| The link preview tooltip is appended to body | `src/webview/features/linkPreviewTooltip.ts:61` |
| The Mermaid config reads root computed style and root theme | `src/webview/extensions/mermaidTheme.ts:270` |
| The OFK embed render defaults its theme to the root theme | `src/webview/extensions/ofkRenderClient.ts:46` |
| Excalidraw receives one theme prop and no internal toggle | `src/webview/excalidraw-panel/ExcalidrawApp.tsx:519` |
| Excalidraw follows root theme changes via the shared event | `src/webview/excalidraw-panel/ExcalidrawApp.tsx:240` |
| The graph webview locks itself to dark | `src/webview/graph-panel/graphWebview.ts:69` |
| The status bar has one two-state sun/moon toggle | `src/webview/shared/flowStatusbar.ts:425` |
| The preset picker previews `option[theme]` for the active mode | `src/webview/shared/flowStatusbar.ts:339` |
| The mode button posts `UPDATE_SETTING` for `flow.theme` | `src/webview/shared/flowStatusbar.ts:428` |
| The Settings page renders a two-option mode select | `src/webview/settings/pages/editorPage.ts:47` |
| The chrome bridge persists theme keys and narrows to two states | `src/editor/flowChromeBridge.ts:22` |
| The editor applies pushed theme changes from the `themeOverride` field | `src/webview/webviewSettings.ts:115` |
| BPMN dark styling is anchored on the root `[data-theme="dark"]` | `src/webview/bpmn-panel/bpmn-dark.css:9` |
| Spreadsheet dark styling is anchored the same way | `src/webview/spreadsheet-panel/spreadsheet-panel.css:86` |
| Chrome icons are generated from a MAP in the generator script | `scripts/generate-phosphor-chrome-icons.js:7` |
| The Phosphor duotone asset for a sunset icon exists | `node_modules/@phosphor-icons/core/assets/duotone/sun-horizon-duotone.svg` |

The BPMN and spreadsheet rows are why those panels stay dark in Evening: a
nested light scope cannot undo rules whose ancestor side matches the dark
root. Do not try to scope them in this change.

## 2. Design

### 2.1 Mode model (shared, pure)

`flow.theme` becomes a three-value mode. Each mode maps to two resolved
two-state themes, one per scope:

| Mode (stored, label) | Chrome theme | Content theme |
| --- | --- | --- |
| `light` (Daylight) | light | light |
| `evening` (Evening) | dark | light |
| `dark` (Night) | dark | dark |

`flow.themePreset` stays orthogonal; every preset already defines a light and
a dark palette in `src/shared/flowThemePresets.ts`, and Evening simply pairs
the preset's dark palette (chrome) with its light palette (content). No
palette, token or generated preset file changes.

### 2.2 Attribute contract

| Element | Attributes | Written by |
| --- | --- | --- |
| `<html>` | `data-theme` (chrome), `data-theme-preset`, `data-flow-mode`, `style="color-scheme: <chrome>"` | Host first paint via `flowHtmlAttrs`; webview via `applyFlowMode` |
| `<body>` | `data-theme` (chrome), `data-theme-preset`, `data-flow-mode` | Same |
| Content containers (`.editor-paper`, drawing canvas container) | `data-flow-content`, `data-theme` (content), `data-theme-preset` | `markContentScope` at creation; `applyFlowMode` on every change |
| Floating overlays (menus, popovers, tooltips, pickers) | `data-theme`, `data-theme-preset` copied from their origin | `applyThemeScope` at open time |

`data-flow-content` and `data-flow-mode` are new names; nothing in the repo
uses them today. The existing CSS needs no new selectors: a content container
carrying `data-theme="light"` + `data-theme-preset="<id>"` matches the light
token block and the preset's light block (verified scopes in section 1), and
`color-scheme` comes along from the existing `[data-theme]` rules.

### 2.3 Scope rules

1. **Root scope = chrome.** `applyFlowMode` writes the chrome theme exactly
   where `applyFlowTheme` wrote before. Everything not explicitly scoped is
   chrome; in Evening it is dark.
2. **Content scope.** `markContentScope(el)` marks a container and stamps the
   content theme on it. `applyFlowMode` re-stamps every
   `[data-flow-content]` element on each mode or preset change, so preset
   switches recolour the paper live.
3. **Overlay origin rule.** An overlay opened from an element copies that
   element's `[data-theme]` scope at open time: from inside the paper it is
   light, from chrome it is dark. Submenus copy from their trigger (a node
   inside the already-scoped menu), so they inherit naturally. Transient
   overlays keep the scope they were opened with; that matches today's
   behaviour for an overlay left open across a live theme switch.
4. **Chrome overlays.** Dialogs, toasts, the find bar, the command palette
   and Presentation Mode mounts never copy a scope; they stay chrome.

### 2.4 Surface classification (Evening)

| Surface | Evening scope |
| --- | --- |
| Markdown editor `.editor-paper` (meta bar + editable body + embedded blocks) | light content |
| Everything else in the editor webview (toolbar, title bar, TOC/inspector panes, frontmatter card, status bar, desk background) | dark chrome |
| Drawing panel: `PanelShell` header/buttons/status bar | dark chrome |
| Drawing panel: Excalidraw widget (canvas + its own toolbars/menus) | light content (via the existing `theme` prop) |
| Spreadsheet, BPMN/DMN/Form, PDF, Office, diagram viewer, HTML outline, `.ofk` editor, graph | dark chrome (unchanged) |
| Settings, Skills Library, Flow Home | dark chrome when following Flow |
| Dialogs, toasts, find bar, command palette, presentation | dark chrome |

## 3. Work packages

### W1 — Shared mode model (`src/shared/flowThemeHtml.ts`)

Add beside the existing helpers (keep `toFlowTheme` and `FlowThemeName`
untouched; the webview still imports them):

```ts
export type FlowThemeMode = "light" | "evening" | "dark";

/** Narrows anything (including untrusted strings); unknown means "light". */
export function toFlowThemeMode(value: unknown): FlowThemeMode;

/** The theme the UI chrome renders in for a mode. */
export function chromeThemeFor(mode: FlowThemeMode): FlowThemeName;

/** The theme editable content renders in for a mode. */
export function contentThemeFor(mode: FlowThemeMode): FlowThemeName;
```

`flowHtmlAttrs(mode, preset)` renders
`lang="en" data-theme="${chromeThemeFor(mode)}" data-theme-preset="${preset}" data-flow-mode="${mode}" style="color-scheme:${chromeThemeFor(mode)}"`,
and `flowBodyThemeAttr(mode, preset)` renders the same three data attributes
for `<body>`. Every host HTML builder already passes the config theme value
into these helpers, so no host HTML file changes semantics — verify with
`rg -n "flowHtmlAttrs\\(" src` that every caller passes the setting value.

### W2 — Webview theme runtime (`src/webview/shared/flowTheme.ts`)

Rename `applyFlowTheme(theme, preset?)` to `applyFlowMode(mode, preset?)`
(atomic rename; no wrapper left behind, `lint:dead-code` fails on leftovers)
and change the exports:

```ts
export interface FlowThemeChange {
  mode: FlowThemeMode;
  chrome: FlowTheme;
  content: FlowTheme;
  preset: FlowThemePresetId;
}
export function getFlowMode(): FlowThemeMode;                       // <html> data-flow-mode
export function getFlowTheme(el?: Element | null): FlowTheme;       // nearest [data-theme]
export function getFlowThemePreset(el?: Element | null): FlowThemePresetId;
export function applyFlowMode(mode: FlowThemeMode, preset?: unknown): void;
export function markContentScope(el: HTMLElement): void;
export function applyThemeScope(el: HTMLElement, origin?: Element | null): void;
export function onFlowThemeChange(cb: (change: FlowThemeChange) => void): () => void;
export function initFlowTheme(initial: unknown, options?: { lockToDark?: boolean }): FlowThemeMode;
```

Behaviour:

- `getFlowTheme(el)` resolves from `el.closest("[data-theme]")`, falling back
  to `document.documentElement`; `getFlowThemePreset(el)` does the same for
  `data-theme-preset`. This single change makes imperative consumers
  scope-aware.
- `applyFlowMode` resolves chrome/content, writes the attribute contract of
  §2.2 on `<html>` and `<body>` (guarded for a missing body, as the current
  code is), keeps the existing `dark` class toggle on the chrome value,
  sets `root.style.colorScheme` to the chrome value, re-stamps every
  `[data-flow-content]` element with the content theme and preset, and
  dispatches `FLOW_THEME_EVENT` with the full `FlowThemeChange` detail when
  anything changed.
- `markContentScope(el)` sets `data-flow-content` and stamps the current
  content theme and preset (read from the root). Call it once when a content
  container is created; `applyFlowMode` keeps it current afterwards.
- `applyThemeScope(el, origin)` copies `data-theme` and `data-theme-preset`
  from `(origin ?? document.documentElement).closest("[data-theme]")` onto
  `el`. Detached or missing origins fall back to the root.
- `onFlowThemeChange` passes the change object (breaking change to the
  callback shape; update every subscriber, listed in W6/W7).
- `initFlowTheme(initial, options)` narrows `initial` with
  `toFlowThemeMode`, keeps `lockToDark` (graph: forced mode `"dark"`,
  following preset broadcasts only), installs the existing single
  `FLOW_THEME_UPDATE` listener reading the mode, and returns the mode.
- The listener reads `data.theme ?? data.payload?.theme` as a mode via
  `toFlowThemeMode`, but keep the existing "ignore the message when the field
  is absent" guard.

### W3 — Host wiring

- `src/config/themeSetting.ts`: `ThemeMode` widens to
  `"light" | "evening" | "dark"`; the explicit-value narrow accepts
  `"evening"`. `resolveEffectiveTheme`'s default and legacy fallback stay
  light/dark only.
- `src/config/settingsRegistry.ts` (`theme` entry): enum
  `["light", "evening", "dark"]`, enumDescriptions
  `["Daylight — light UI and light content", "Evening — dark UI, light content", "Night — dark UI and dark content"]`,
  and a description naming the three modes. Regenerate the schema with
  `npm run generate:settings-schema` (this edits `package.json`; never by
  hand). `lint:arch` settings-registry parity checks the result.
- `src/shared/messageTypes.ts`: `FLOW_THEME_UPDATE` payload becomes
  `{ theme: FlowThemeMode; preset: FlowThemePresetId }` (import the type
  from `src/shared/flowThemeHtml.ts`). No new message type: the status bar
  keeps using `UPDATE_SETTING`.
- `src/services/flowThemeBroadcaster.ts`: `broadcastFlowTheme(mode, preset)`
  narrows with `toFlowThemeMode`. `src/features/activation/flowTheme.ts`
  passes `config.theme` unchanged (types flow; no edit expected — verify).
- `src/editor/flowChromeBridge.ts`: `persistFlowThemeSetting` narrows the
  `theme` key with `toFlowThemeMode` instead of the two-state check.
- `src/editor/webviewSettingsSync.ts`: still sends `themeOverride: cfg.theme`
  (wire name is settled by ADR 0004); update the comment beside it to say the
  field carries the mode.
- `src/editor/handlers/settings/coreSettingsHandler.ts`: the settings snapshot
  keeps calling `resolveEffectiveTheme`; its type widens with W3's change.
- `src/webview/webviewSettings.ts` `applyAppearance`: replace the two-state
  guard so an accepted push applies the mode:

```ts
const rawMode = message.themeOverride;
const nextMode =
  rawMode === "light" || rawMode === "evening" || rawMode === "dark"
    ? rawMode
    : undefined;
const nextPreset =
  typeof message.themePreset === "string" ? message.themePreset : undefined;
if (nextMode !== undefined || nextPreset !== undefined) {
  applyFlowMode(nextMode ?? getFlowMode(), nextPreset);
}
```

- `src/shared/flowThemePresets.ts` header comment (line 4) says
  "`flow.theme` stays the Light/Dark mode" — update it to the three modes.
- `src/features/activation/flowTheme.ts` needs no logic change; the
  configuration listener already reacts to `flow.theme`.

### W4 — Mode control surfaces

- Status bar (`src/webview/shared/flowStatusbar.ts`): track
  `currentMode: FlowThemeMode` and `currentPreset` from the change object.
  `toggleMode()` cycles `["light", "evening", "dark"]` forward from the
  current mode, calls `applyFlowMode(next)`, and posts
  `UPDATE_SETTING` with `key: "flow.theme"` and the mode value (the existing
  post at line 428, value now a mode). The mode button shows the current
  mode's icon: `sun` (Daylight), the new `sun-horizon` (Evening), `moon`
  (Night), with
  `aria-label`/`title` `Switch to Daylight mode` and friends, and
  `bar.dataset.themeMode = change.mode`. The preset picker call
  (`renderThemePicker(change.chrome, change.preset)`) keeps previewing the
  chrome-side palette, which in Evening is the dark swatches — the picker
  itself opens from the dark status bar.
- Evening icon: add `"sun-horizon"` to the MAP in
  `scripts/generate-phosphor-chrome-icons.js` and run
  `npm run generate:phosphor-icons` (the duotone asset
  `sun-horizon-duotone.svg` exists in `@phosphor-icons/core`). Daylight and
  Night keep `sun` and `moon`.
- Settings page (`src/webview/settings/pages/editorPage.ts`): the mode item
  becomes label `Mode`, options
  `light`→`Daylight`, `evening`→`Evening`, `dark`→`Night`, and a description
  that names the content behaviour ("Evening keeps the document page light
  while the UI goes dark") and keeps the never-follows-VS-Code sentence.
- Flow Home (`src/webview/home-panel/index.tsx`) and the graph webview keep
  their behaviour: `initVsCodeTheme` maps the VS Code theme to the mode
  `light`/`dark` (never Evening), and the graph keeps
  `initFlowTheme("dark", { lockToDark: true })`.

### W5 — Content scopes

- Markdown paper: in `src/webview/utils/editorMeta.ts`, right after
  `paper.className = "editor-paper"` (line 80), call
  `markContentScope(paper)` (import from `../shared/flowTheme`). The paper
  wraps the meta bar and the editable root, so embedded blocks, code fences,
  tables, alerts, drawing previews and inline pickers all inherit the light
  scope through existing CSS. Presentation Mode's
  `display: contents` rule does not affect attribute inheritance.
- Drawing panel (`src/webview/excalidraw-panel/ExcalidrawApp.tsx`): the
  `<div className="drawing-panel-canvas">` gets a ref; on mount call
  `markContentScope(ref.current)`. The Excalidraw `theme` prop becomes the
  content theme: initialize with
  `contentThemeFor(toFlowThemeMode(initialTheme))` and subscribe with
  `onFlowThemeChange((change) => setTheme(change.content))` (replacing the
  root-theme subscription at line 240). `parseSnapshot` already deletes a
  scene-stored theme; keep that.
- Nothing else gets a content scope in this change (§2.4).

### W6 — Origin-scoped overlays

Central change in `src/webview/core/uiDomOverlays.ts`
(`showFloating`, line 159): add `themeOrigin?: Element | null` to
`FloatOptions`, and before the element is shown call
`applyThemeScope(el, !isPoint(anchor) ? anchor : (opts.themeOrigin ?? null))`
(import from `../shared/flowTheme`). Keep the file under the 800-line cap:
the only additions are the option field and this one call.

Point-anchored context menus: add `origin?: Element | null` to
`OpenContextMenuOptions` in `src/webview/core/uiDomContextMenu.ts` and pass it
to `showFloating` as `themeOrigin`. Update the four call sites to pass the
invoking element (the context-menu event target):

- `src/webview/features/contextMenu.ts:83`
- `src/webview/features/tableContextMenu.ts:178`
- `src/webview/features/image/contextMenu.ts:397`
- `src/webview/bpmn-panel/BpmnApp.tsx:156`

`FloatingBar` (`src/webview/components/FloatingBar.tsx`) gains an optional
`themeOrigin?: Element | null` prop forwarded into `showFloating`; the
selection-bar call site passes the ProseMirror root (`view.dom`) so the
formatting bar follows the paper.

Overlays appended to `document.body` without `showFloating` call
`applyThemeScope(el, origin)` at open time:

- `src/webview/components/SuggestionList.ts:53` — origin: the editor view DOM.
- `src/webview/extensions/blockSelection.ts:407` — origin: the editor view DOM.
- `src/webview/features/linkPreviewTooltip.ts:61` — origin: the hovered link.
- `src/webview/features/linkPopover.ts` — origin: the popover's anchor
  element (locate the container creation in the file).
- `src/webview/features/emojiPicker.ts:157` — origin: the trigger or the
  editor view DOM (see W7 for its colour reads).
- `src/webview/utils/iconPicker.ts:770` — origin: the anchor button.

Already covered by the central `showFloating` change (verify only):
`src/webview/utils/categoryStyles.ts:102`,
`src/webview/core/uiDomCombobox.ts:323`,
`src/webview/extensions/blockPropertiesCard.ts:215`,
`src/webview/components/Menu.tsx:100`,
`src/webview/components/Popover.tsx:67`, and the menu/tooltip/hovercard
builders inside `src/webview/core/uiDomOverlays.ts`.

Deliberately not scoped (chrome): `src/webview/core/dialogSystem.ts:222`,
`src/webview/core/dialogForm.ts:386`,
`src/webview/features/searchOverlay.ts:458`,
`src/webview/extensions/CommandRegistry.ts:88`,
`src/webview/features/focusMode.ts:102`,
`src/webview/features/aiRefineUI.ts:298`, and Presentation Mode mounts.

### W7 — Imperative colour consumers become scope-aware

- Mermaid (`src/webview/extensions/mermaidTheme.ts`,
  `src/webview/extensions/mermaid.ts`):
  `buildMermaidConfig(forceLight, scopeEl?)` reads computed style from
  `scopeEl ?? document.documentElement` and resolves `dark` via
  `getFlowTheme(scopeEl)`. Thread the diagram wrapper element from each
  render path into `initializeMermaid`/`mermaid.initialize` so a block inside
  the Evening paper renders light; the export path keeps `forceLight`, and
  the window-focus re-initialization keeps the root scope (diagrams
  re-render on theme changes through the existing
  `src/webview/extensions/textDiagramCard.ts:422` listener). Find every
  config build with `rg -n "buildMermaidConfig\\(" src`.
- OFK embeds (`src/webview/extensions/ofkRenderClient.ts:46`): the default
  theme argument resolves the root; change the call sites (find with
  `rg -n "requestOfkRender\\(" src`) to pass `getFlowTheme(wrapperEl)` of the
  embed card they render, so embeds inside the Evening paper render light.
- Emoji picker (`src/webview/features/emojiPicker.ts`): after W6 scopes the
  overlay, `applyPickerTheme` must read computed style from the picker
  element (not `document.body`), and `isCurrentThemeDark()` becomes
  `getFlowTheme(pickerEl) === "dark"`; then the picker's Flow-token colours
  match the scope it opened from.

### W8 — Tests (write with the code, one layer per piece)

- Shared mapping: extend `src/__tests__/shared/flowThemeHtml.test.ts` —
  `toFlowThemeMode` narrowing, `chromeThemeFor`/`contentThemeFor` for all
  three modes, and `flowHtmlAttrs`/`flowBodyThemeAttr` output per mode
  (Evening: `data-theme="dark"` plus `data-flow-mode="evening"`).
- Webview runtime: extend `src/__tests__/webview/shared/flowTheme.test.ts` —
  `applyFlowMode` root/body attributes, `[data-flow-content]` re-stamping on
  mode and preset changes, `markContentScope`, `applyThemeScope` copying from
  a light origin inside a dark root (and falling back to the root for a
  detached origin), `getFlowTheme(el)` nearest-scope resolution,
  `lockToDark` (existing case updated to the mode API), and the broadcast
  listener applying a mode.
- Host settings: extend `src/__tests__/config/themeSetting.test.ts`
  (explicit `evening` wins; invalid stays light; legacy fallback unchanged),
  `src/__tests__/services/flowThemeBroadcaster.test.ts` (Evening payload),
  `src/__tests__/features/activation/flowTheme.test.ts` (mode broadcast), and
  `src/__tests__/editor/handlers/flowChromeHandler.test.ts` (persisting
  `flow.theme: "evening"`). `src/__tests__/config/themeMigration.test.ts`
  must keep passing untouched (legacy values are never Evening).
- Overlays: extend `src/__tests__/webview/ui/uiContextMenu.test.ts` (and the
  menu tests in that folder) — an `openContextMenu` with a light-scope origin
  inside a dark root renders light; a `showFloating` element anchor copies
  its scope; a point anchor without `themeOrigin` stays root-scoped.
- Mermaid: extend `src/__tests__/extensions/mermaid/mermaid-color-scheme.test.ts`
  — `buildMermaidConfig(false, scopedEl)` resolves `dark` from the scope
  element's attributes (jsdom: the flag path is attribute-driven, so it is
  testable without real computed styles).
- Playwright (`src/__tests__/playwright/themes.spec.ts`, harness pages under
  `src/__tests__/playwright/harness/`): add Evening cases — editor body and
  sidebar dark while `.editor-paper` resolves the active preset's light
  tokens (run once with `flow` and once with a curated preset), a Mermaid
  block and a code fence light inside the paper, the category chooser light
  from the document meta chip and dark from the properties panel, the mode
  button cycling and persisting through `UPDATE_SETTING`, and the drawing
  panel chrome dark with the Excalidraw widget light.
- E2E: extend `src/__tests__/e2e/07-mermaid.spec.ts` (it already drives the
  dark theme at line 75) with an Evening case asserting the diagram renders
  the light palette inside the paper.
- Visual: add an Evening capture for the editor frame following the existing
  dark capture pattern; Daylight and Night captures must be byte-identical
  to their current baselines.

### W9 — Decision record and docs

- New ADR via `npm run adr:new`: "Three-mode theme — Daylight, Evening,
  Night". Record: the mode model and mapping table (§2.1), the attribute
  contract (§2.2), the scope and overlay-origin rules (§2.3), the surface
  classification (§2.4), why other panels stay chrome
  (`src/webview/bpmn-panel/bpmn-dark.css:9` and
  `src/webview/spreadsheet-panel/spreadsheet-panel.css:86` anchor on the root
  dark scope), and that it supersedes ADR 0004's two-mode rule while ADR
  0004 stays active for tokens and presets. Regenerate the catalog with
  `npm run generate:adr-catalog`.
- `harness/docs/DESIGN.md`: update the §1 settled-theme paragraph (three
  modes, content scope, overlay origin) and the §8.6 non-goals entry (the
  no-auto/no-VS-Code-following rules stay; add that Evening's light content
  is limited to the paper and the drawing widget by decision).
- `docs/site/07.reference/01.settings-and-privacy.md` (theme row),
  `docs/site/02.writing/01.writing.md` (the ⋯ More row mentions the theme),
  and `README.md` (the themes bullet): describe the three modes.
- `AGENTS.md` settled-decisions row for themes points at ADR 0004; add the
  new ADR next to it.

## 4. Acceptance criteria mapping

| AC | Check |
| --- | --- |
| AC-001 | `src/__tests__/config/themeSetting.test.ts` and registry parity lints; `npm run generate:settings-schema` then `npm run lint:arch` |
| AC-002 | Evening frames in `npx playwright test src/__tests__/playwright/themes.spec.ts` on `flow` and one curated preset |
| AC-003 | Same Playwright run (embedded Mermaid/code/table) plus the Evening case in `npm run test:e2e -- src/__tests__/e2e/07-mermaid.spec.ts` |
| AC-004 | Playwright category-chooser frames plus the overlay unit tests of W8 |
| AC-005 | Status-bar Jest/Playwright cycle cases; a live preset switch keeps the mode |
| AC-006 | Drawing-panel Evening capture in the themes spec or the visual suite |
| AC-007 | Full `npm run test:visual` plus the touched E2E run, with no baseline churn outside new Evening captures |

Gate: `npm run gate` (this change touches `src/webview/` and `src/shared/`,
so the visual tier is included), then the mandatory `flow-review`, then
`npm run feature:finish --spec specs/208-evening-mode`.

## 5. Pitfalls — read before coding

- **Do not duplicate light tokens anywhere.** No new CSS, no
  `[data-flow-mode="evening"] .editor-paper { … }` overrides. The nested
  `data-theme` scope rides the existing token architecture; that is the whole
  point. New CSS in this change should be zero (the status-bar icon is a
  generated SVG asset, not CSS).
- **Never scope themes to `body`** (ADR 0004's shadowing bug) and never add a
  bare `:root` alias for a `var()` value; the theme-safe alias rule in
  `harness/docs/DESIGN.md § 9` exists because of exactly that.
- **Popover API overlays still resolve tokens through the DOM tree.**
  `showPopover` renders in the top layer, but the element stays a
  `document.body` descendant, so copying attributes onto it works. Do not
  move mounts.
- **Keep wire names.** `SETTINGS_UPDATE.themeOverride` and the legacy
  `flow.themeOverride` setting keep their names (ADR 0004); only the value
  union widens. No new message types; the status bar keeps `UPDATE_SETTING`.
- **Outside Evening the overlay copy must be a no-op.** In Daylight and
  Night the root and content themes are equal, so `applyThemeScope` writes
  the same values the root already had. If any test shows a Daylight/Night
  diff, the copy is wrong.
- **Do not touch** `src/webview/bpmn-panel/bpmn-dark.css:9`,
  `src/webview/spreadsheet-panel/spreadsheet-panel.css:86`,
  `src/webview/features/presentation.ts:584` (presentation pages set their own
  `data-theme`), the graph lock, or `flow.homePanelTheme`.
- **Invalid values narrow to Daylight** everywhere (host narrow, HTML attrs,
  broadcast listener), exactly like the current two-state code narrows to
  light; a stored `"evening"` read by an older Flow build degrades to light,
  which is accepted.
- **First paint.** Host-rendered HTML carries the mode (W1), and content
  containers are stamped at creation (W5), so an Evening paper never renders
  dark first. The paper is created after `initFlowTheme` runs
  (`src/webview/editor.ts:1232` before DOM ready; the paper later), which is
  why `markContentScope` reads the already-initialized root.
- **`src/webview/core/uiDomOverlays.ts` is 746 lines.** The 800-line ESLint
  cap leaves room for ~6 added lines only; keep the copy call one line by
  doing the work inside `applyThemeScope` (W2).
- **Contrast is already proven per palette.** Evening reuses the exact light
  and dark palettes that `src/__tests__/shared/flowThemePresets.test.ts`
  already asserts; no new pairs are introduced, so do not weaken or skip
  those tests — extend, never replace.

## 6. Sizing

About 20 production files (two shared, six host, ten webview, plus two
generated artifacts), about 12 test files, one ADR and four doc pages. The
risky surfaces are the overlay call sites (W6) and the Mermaid render path
(W7); everything else is mechanical widening. Expect one focused
implementation session plus one verification session.
