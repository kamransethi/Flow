---
id: "0036"
title: "Three-mode theme: Daylight, Evening, Night"
status: active
date: 2026-12-22
---

# ADR 0036 — Three-mode theme: Daylight, Evening, Night

## Rule

`flow.theme` is a three-value mode: `"light"` (Daylight), `"evening"`
(Evening) or `"dark"` (Night), default `"light"`. `flow.themePreset` stays an
independent palette family. Evening is a composition, not a third palette: the
UI chrome is dark and the editable content is light, using the active preset's
dark palette for chrome and its light palette for content. It supersedes the
two-mode rule of ADR 0004; ADR 0004 stays active for tokens and presets.

- **Mapping.** One pure shared mapping (`src/shared/flowThemeHtml.ts`) derives
  two resolved themes from a mode: `light` → (light, light), `evening` →
  (dark, light), `dark` → (dark, dark). The webview root keeps the two-state
  `data-theme` for chrome; no CSS token rule changes.
- **Scopes.** The root `<html>`/`<body>` carry `data-theme` (chrome),
  `data-theme-preset`, `data-flow-mode` and the chrome `color-scheme`. Every
  content surface is marked with `data-flow-content` and receives the content
  theme plus preset; `applyFlowMode` re-stamps all content scopes on every mode
  or preset change. Content scopes in this decision: the Markdown editor's
  `.editor-paper` (meta bar, editable body and embedded blocks) and the
  drawing panel's Excalidraw widget (`theme` prop) inside its dark
  `PanelShell`.
- **Overlay origin rule.** Floating overlays copy `data-theme` and
  `data-theme-preset` from their origin at open time via
  `applyThemeScope`: `showFloating` copies from an element anchor,
  point-anchored context menus pass the invoking element as `origin`, and
  body-appended pickers/tooltips/bars copy from their trigger. A menu opened
  from the paper is light; the same menu opened from a side panel or toolbar
  stays dark. Submenus inherit their parent menu's scope. Outside Evening the
  copy is a no-op because root and content themes are equal.
- **Chrome overlays.** Dialogs, toasts, the find bar, the command palette and
  Presentation Mode mounts stay chrome. Transient overlays keep the scope they
  opened with.
- **Other surfaces stay chrome in Evening.** Spreadsheet, BPMN/DMN/Form
  modelers, PDF, Office, diagram viewer, HTML outline, `.ofk` file editor,
  graph (always dark), Settings, Skills Library and Flow Home render dark
  chrome. Root-anchored descendant selectors such as
  `src/webview/bpmn-panel/bpmn-dark.css` and
  `src/webview/spreadsheet-panel/spreadsheet-panel.css` mean a nested light
  scope cannot undo them; promoting a panel is its own change.
- **Imperative colour consumers resolve their scope.** `getFlowTheme(el)` /
  `getFlowThemePreset(el)` read the nearest `[data-theme]` ancestor. The
  Mermaid config builder, OFK embed render requests and the emoji picker pass
  their scope element instead of the document root.
- **Wire names.** `FLOW_THEME_UPDATE` carries the mode in `theme`;
  `SETTINGS_UPDATE.themeOverride` and the legacy `flow.themeOverride` setting
  keep their names (ADR 0004) and only accept `light`/`dark` on the legacy key.
  Unknown values narrow to Daylight everywhere.
- **Controls.** The shared status bar keeps one mode button; it cycles
  Light → Evening → Dark, shows the current mode's icon (`sun`,
  `sun-horizon`, `moon`) and an accessible `Switch to … mode` label naming the
  next mode, and persists through
  `UPDATE_SETTING` (`flow.theme`). The preset popover previews the active
  preset's chrome-side palette. The Settings → Editor row is a three-option
  select (Daylight / Evening / Night).

## Enforcement

Jest: `src/__tests__/shared/flowThemeHtml.test.ts` (mapping, first-paint
attrs), `src/__tests__/webview/shared/flowTheme.test.ts` (scopes, origin copy,
broadcast, lock, VS Code mapping), `src/__tests__/config/themeSetting.test.ts`,
`src/__tests__/shared/flowThemePresets.test.ts` (registry enum and Editor
options), broadcaster/bridge/activation suites, and the Mermaid config scope
case. Playwright: `src/__tests__/playwright/themes.spec.ts` (Evening paper and
chrome tokens on `flow` and one curated preset, origin-scoped menus, mode
cycle and persistence). E2E: `src/__tests__/e2e/07-mermaid.spec.ts` (Evening
Mermaid uses the paper's light tokens).

## Why

Users writing in the evening want the surrounding UI dark while the document
they edit stays a light page. Every Flow preset already defines light and dark
palettes, and the token layer already resolves `[data-theme]` on any element,
so Evening costs no new palette or CSS tokens; nesting a light scope inside a
dark root is the smallest change. The real complexity is scope ownership:
overlays are portaled to `document.body` and renderers read the root's
computed style, so both need to follow the content/chrome boundary.

## Consequences (optional)

- New list-type panels default to chrome; any panel promoted to content must
  be marked with `markContentScope`, pass its scope element to imperative
  colour readers, and replace root-anchored dark CSS selectors.
- A stored `"evening"` value read by an older Flow build degrades to Daylight.
- Adding the `sun-horizon` chrome icon required regenerating
  `src/webview/icons/phosphorIcons.ts`.

## Alternatives rejected (optional, one-liners)

- A separate UI-theme and content-theme setting: adds a fourth state and a
  second control nobody asked for.
- Evening as an eleventh preset: duplicates light/dark token layers per
  preset and breaks the preset/mode split.
- CSS-only light overrides keyed on a root mode attribute: duplicates the
  light token layer outside the generated preset files.
- Mounting overlays inside the content container: breaks fixed positioning,
  the Popover API and overflow clipping.
