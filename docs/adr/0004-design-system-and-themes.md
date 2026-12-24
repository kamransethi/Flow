---
id: "0004"
title: "Design system and themes"
status: active
date: "2026-06-23"
---

# ADR 0004 — Design system and themes

## Rule

The Flow theme is independent of VS Code. `flow.theme` (`"light"` | `"dark"`, default `"light"`) is the mode; it never follows the VS Code theme and has no `auto` mode. A second setting, `flow.themePreset` (`"flow"` plus ten curated ids, default `"flow"`), selects the palette family. The two dimensions are independent.

- **Theme setting.** `getExtensionConfig().theme` is `theme` if set explicitly, else legacy `themeOverride` if set explicitly, else `"light"`. Within a key the most specific scope wins (folder, workspace, user). Logic lives in `src/config/themeSetting.ts`; no reader resolves it by hand.
- **Migration.** On activation (`loggingActivator`, first in order) `migrateLegacyThemeSetting` copies an explicit `themeOverride` to `theme` at the scope it was set (user or workspace), but only when `theme` has no explicit value. It logs one line, never throws and is idempotent; it does not delete the legacy value.
- **Deprecation.** `themeOverride` stays declared with a `deprecationMessage` (new optional registry field, emitted by the schema generator) and is hidden from the Settings panel.
- **Wire names.** Theme changes persist through `UPDATE_SETTING` (`flow.theme`, `flow.themePreset`); the legacy `themeOverride` config field and `themeOverride` field of `SettingsUpdatePayload` keep their names while the theme value is migrated.
- **One preset catalog.** `src/shared/flowThemePresets.ts` owns preset ids, labels, vibes and the six base tokens (Canvas, Surface, Border, Text, Muted, Accent) for Light and Dark, plus each mode's accessible accent ink, solid action accent, white on-accent ink and code syntax palette. Unknown values narrow to `"flow"` on the host, in HTML attributes and in webview messages.
- **Generated preset CSS.** `scripts/generate-theme-presets.js` emits one `src/webview/shared/themes/theme-<id>.css` per preset with selectors `[data-theme="light"][data-theme-preset="<id>"]` and `[data-theme="dark"][data-theme-preset="<id>"]`. `tokens.css` imports them after `flow-light.css` / `flow-dark.css` and before `vscode.css`; `"flow"` adds no overrides. Generated files are never hand-edited.
- **Applying the theme.** `applyFlowTheme(theme, preset?)` (`src/webview/shared/flowTheme.ts`) runs in every webview bundle. It sets `data-theme`, `data-theme-preset` and `color-scheme` on `<html>` and `<body>` and emits `{ theme, preset }`. `flowHtmlAttrs(theme, preset)` and `flowBodyThemeAttr(theme, preset)` render the attributes on first paint; `initFlowTheme` reads the host-rendered preset before first use and follows `FLOW_THEME_UPDATE` `{ theme, preset }` broadcasts. `broadcastFlowTheme(theme, preset)` / `src/services/flowThemeBroadcaster.ts` and the configuration listener cover both `flow.theme` and `flow.themePreset`; setting a mode alone keeps the active preset.
- **Quick switching.** One shared Flow status bar (`src/webview/shared/flowStatusbar.ts`, React mount `components/FlowStatusbar.tsx`, rendered by `PanelShell` and directly by the editor/Office/`.ofk` shells) appears on every document/panel webview: Markdown editor, Office, PDF, spreadsheet, diagram viewer, BPMN, drawing, HTML outline, graph and `.ofk` file editor. It shows the active theme name (opening a two-column swatch-card popover built from `FLOW_THEME_PICKER_OPTIONS`) and one sun/moon toggle button for Light/Dark. Both apply immediately through `applyFlowTheme` and persist through `UPDATE_SETTING` for `flow.themePreset` or `flow.theme`; every surface follows host broadcasts. Settings, Skills Library and Flow Home are excluded from the footer; the OpenFlowKit canvas keeps its third-party top bar.
- **Token layers.** `src/webview/shared/tokens.css` is the only entry and imports, in order: `tokens/primitives.css` (warm neutral and night ramps, blue/green/yellow/orange/red/purple), `themes/flow-light.css` and `themes/flow-dark.css` (primitives mapped to `--color-*` semantic tokens), the generated preset theme files, `tokens/scales.css`, `tokens/semantic.css` (theme-independent constants and aliases) and `tokens/components.css` (`--btn-*`, `--control-*`, `--menu-*`, `--popover-*`, `--dialog-*`). Components use semantic or component tokens, never primitives.
- **Scopes.** Light is `:root, [data-theme="light"]`; dark is `[data-theme="dark"]`. Nothing is scoped to `body`. Layers whose values are `var()` references are declared on `:root, [data-theme="light"], [data-theme="dark"]`, so they resolve identically whether `data-theme` sits on `<html>` or `<body>`.
- **Scales.** UI type 11/12/13/14/16 and weights 400/500/600; space 0 to 32 (`--space-*`); control heights 24/28/32 (`--control-h-*`); radii 4/6/8/full (`--r-*`); elevation `--elev-0` to `--elev-3`; motion `--dur-*` 100/150/250 ms and `--ease-*`; one `--focus-ring`; z-index ladder sticky, menu, floating, modal, tooltip, system.
- **Accessible text accent and solid actions.** Presets keep the raw spec accent on `--color-accent` (tints, decorative rules and palette swatches), derive `--color-accent-text`, `--color-accent-text-hover`, `--color-fg-link` and the `--syntax-*` text roles from an accessible ink, and generate a contrast-safe `--color-accent-solid` / `--color-accent-solid-hover` pair for primary buttons and checked controls with white `--color-fg-on-accent` in both modes (the Flow Light default keeps blue-600; Flow Dark uses blue-600 instead of the light blue link accent). Standalone text `color` declarations use `--color-accent-text`; focus rings use `--color-focus`, which equals the accessible accent ink in presets so it clears 3:1. Muted, subtle and placeholder inks mix toward primary text to clear 4.5:1 on every text surface, selected/accent-subtle tints are tuned for accent text on them, and status inks (`--color-danger`, `--color-success`, `--color-warning`) plus the separate `--color-danger-solid` / `--color-fg-on-danger` pair clear 4.5:1 on the themed surfaces. Code syntax colours are hand-tuned per preset/mode. Dark status tints (`--accent-*-light`) derive with `color-mix()` from the dark accents over the dark surface. Spec 204-theme-contrast records the contrast audit and its component fixes.
- **Fonts.** Flow defaults to Inter (UI) and IBM Plex Mono (code), both bundled in `shared/fonts.css`. `--font-sans`, `--font-mono`, `UI_FONT_STACK` / `CODE_FONT_STACK` in `fontStacks.ts` and the `fontHeading`, `fontBody` and `fontCode` setting defaults agree on these, with fallbacks on macOS, Windows and Linux. A user's explicit font value is kept.
- **Graph.** The graph canvas is always dark through its own `--graph-*` set in `themes/graph.css` (D3 inline styling, never `--vscode-*`); the graph panel chrome and its shared Flow status bar follow the Flow theme/preset. Out of scope for presets: exports, presentation backdrops, Mermaid colour schemes, embedded diagram viewers and the graph canvas keep their own palettes; custom user presets are not part of this decision.
- **New tokens only.** The legacy aliases are deleted; their names are retired and fail the lint in CSS and TS. New code uses semantic token names. Every pre-existing consumer migrates to the semantic tokens.

### Styling tiers

Pick the styling idiom by tier. Reuse before you create: check the component catalog in `harness/docs/DESIGN.md` § 7 before styling any new control.

| Tier | What | Where | Rule |
|------|------|-------|------|
| 1. Tokens | Every design value | `src/webview/shared/tokens.css` | Never hardcode a value; reference a token. Exposed to utilities via `@theme`. |
| 2. Component layer | Reusable UI patterns | `src/webview/shared/ui/*.css` (entry `index.css`), catalogued in `harness/docs/DESIGN.md` § 7 | A recurring pattern, or anything rendered in imperative or ProseMirror DOM, is a semantic component class built from tier-1 tokens. |
| 3. Local utilities | One-off layout | Inline `className` in React markup | Inline Tailwind only for local, non-reusable layout (flex, gap, width). Never for a reusable pattern, and never to re-implement a tier-2 component. |

- The component layer (`.btn*`, `.input`, `.select`, `.field*`, `.dialog*`, `.checkbox-row`, `.radio-row`, `.toast`, `.spinner`, ...) is the shared vocabulary.
- The settings panel uses the shared component classes (`.input`, `.select`, `.field-label`) in `src/webview/chrome/settings/` controls; the component layer is imported through `src/webview/settings/settings.tw.css`. Inline utilities there are only for page and section layout.
- A reusable pattern found in a feature file is promoted into the component layer and catalogued, not cloned locally.

### Tokens and classes

In webview CSS, reference a token from `src/webview/shared/tokens.css` for every color, space, radius, shadow, font size and z-index; never hardcode hex or add a fallback hex inside `var()`.

- Hex values are permitted only in `tokens.css` (and `*.generated.css`). Add a new color as a token first.
- A z-index of 100 or more must use a named token (`--z-dropdown`, `--z-modal`, ...); 1-99 is exempt.
- Do not use `--vscode-button-*` or `--vscode-charts-*` in webview components; use `--surface-button`, `--accent-blue`, etc. The `graph/` directory is exempt from the lint.
- The lint scans CSS only; keep literal hex out of new TypeScript by review.
- Name webview CSS classes with flat hyphenation and no namespace prefix, and use the identical string in the JS `className` assignment and the CSS selector. Do not add new product-prefixed classes or keyframes. Do: `.link-popover-btn-primary`; don't: `.flow-link-popover-btn--primary`.
- Rename JS and CSS atomically; a half-rename is a silent runtime failure. Rebuild the compiled CSS (`scripts/build-webview.js`) after editing `editor.components.css`.
- Existing `--flow-*` custom properties are legacy; do not add new ones.

### Cascade layers

- **One layer order**, declared once in `src/webview/shared/layers.css` and imported first by every bundle entry and Tailwind entry: `properties, theme, base, vendor, tokens, content, components, utilities, ui, widgets, features, overrides`. Every source CSS file wraps its rules in one layer. `vendor` holds codicons and prosemirror-tables (restyled by Flow); `widgets` holds pdf.js, bpmn-js, Excalidraw and IronCalc, above the shared components and below feature CSS, so generic shared classes never restyle a third-party widget.
- **No `!important`** except over third-party inline styles, each with a `/* !important: reason */` comment and on the lint allow-list.
- **One file per component**, at most 500 lines; a class's base rule lives in one file.
- **Shrink-only baseline** `harness/checks/baselines/design-tokens-baseline.json` freezes the literal colours, shadows, radii, font sizes and small z-index values left in CSS and the literal colours in webview TS. A new literal fails; an entry higher than the real count fails as stale.
- **Generated token docs.** `npm run generate:design-tokens` writes the token tables to `harness/docs/DESIGN-TOKENS.md`; `lint:design-tokens-doc` (in `lint:all`) fails when they drift.

## Enforcement

`npm run lint:css` (`harness/checks/lint-design-tokens.js`): no hardcoded hex outside `tokens.css` and `*.generated.css`, no raw z-index of 100 or more, no `--vscode-button-*` or `--vscode-charts-*` outside the graph panel, no `var()` fallback hex, no BEM `__` or `--` selectors, retired legacy token names, and `!important` only on the allow-list. The no-prefix class rule and tier choice are review only. `npm run lint:design-tokens-doc`; `scripts/generate-theme-presets.js --check` and `npm run generate:design-tokens` are the write guards for generated files. Jest `src/__tests__/shared/flowThemePresets.test.ts` (catalog/registry parity, generator `--check`, contrast pairs for text, accent ink, on-accent and code syntax), `src/__tests__/webview/tokenLayers.test.ts` (import order, selector scope, `color-scheme`, dark overrides a subset of light, no property declared in two layers, token coverage), `tokenDefinitions.test.ts` (no undefined `var()`), `fontStacks.test.ts` (tokens, stacks and defaults agree), `src/__tests__/architecture/designTokensLint.test.ts`, `designTokensDoc.test.ts`; Playwright visual specs and the themes spec (production editor tokens and fresh frame screenshots). <!-- lint-docs-ignore -->

## Why

The webview renders inside VS Code themes, so hardcoded colours and `--vscode-*` chrome tokens drift with the host; Flow's own layered tokens keep one design language and separate palette, meaning and component shape. The Flow theme is independent of VS Code so it looks the same in every host theme, and light is never scoped to `body` because that shadowed `data-theme="dark"` on `<html>` and produced white pages with dark cards. Utility clusters work only in React markup, while semantic classes work in React, imperative DOM and ProseMirror content, so reusable patterns must be classes. Files that used `@layer` lost to unlayered files of the same specificity, which bred `!important` and multi-file duplication; one declared order and machine-checked rules make the right choice the default. A shared preset catalog plus generated CSS keeps the ten curated themes impossible to drift from the Settings enum, the status-bar picker and contrast checks while `"flow"` keeps existing users' appearance unchanged.

## Consequences

- `tokens.css` is the canonical record of the visual identity; details in `harness/docs/DESIGN.md`. Both `<html>` and `<body>` carry `data-theme`; either works.
- The settings bundle ships some component rules it does not use (dialog primitives), accepted for a single vocabulary. New surfaces default to the component layer.
- Class names are plain strings, so a JS/CSS mismatch is only prevented by atomic renames; grepping a class name finds its definition and every assignment site. Convention summary: `harness/docs/DESIGN.md` § 9.
- A new CSS file starts with `@layer <name> {`; a new bundle imports `shared/layers.css` first. Codicons honour the `Icon` size prop (12/14/16/20): with `codicon.css` in `vendor`, the `ui`-layer `.ui-icon-*` classes in `shared/ui/button.css` set the codicon font-size (and SVG width/height) from `--icon-size-*` without a codicon-specific rule.
- Every Flow-following webview validates its preset on first paint; malformed stored or messaged values never leave a partial theme. New CSS must not use `--color-accent` directly for standalone `color`; use `--color-accent-text` (or the raw accent only for tints/rules). Solid action/checked-control surfaces use `--color-accent-solid` / `--color-accent-solid-hover` with `--color-fg-on-accent`; destructive solid buttons use `--color-danger-solid` with `--color-fg-on-danger`.
- Users on the old defaults (Segoe UI headings, Consolas code) who never set a value now get Inter and IBM Plex Mono. Anything reading `themeOverride` from raw configuration sees stale data; use `getExtensionConfig().theme`.

## Alternatives rejected

- CSS-in-JS / Tailwind for the editor: does not compose with ProseMirror-rendered DOM.
- VS Code semantic tokens or following the VS Code theme: Flow must look the same in every host theme, and host tokens do not cover the editor's own accents.
- Runtime theme detection: CSS custom properties already handle it.
- Utilities everywhere: impossible in imperative and ProseMirror DOM. Component classes only: forces a named class for every one-off wrapper.
- Keep a product prefix: no benefit in a self-contained bundle. BEM (`block__element--modifier`): contradicts the flat convention used across the codebase.
- A `body`-scoped light theme: reintroduces the shadowing bug. Renaming all tokens at once: a large diff with no way to prove no visual change.
- Rename `themeOverride` without a fallback: silently resets every user to light. Rename the wire message and payload now: churns both sides for no behavior change.
