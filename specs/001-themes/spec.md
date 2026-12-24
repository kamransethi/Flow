# Feature Specification: themes

**Mockup**: `specs/001-themes/flow-themes-placemat.html`
**Spec**: `001-themes`
**Created**: 2026-12-19
**Status**: Implemented (2026-12-19)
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

Flow treated Light and Dark as the whole theme system: `flow.theme` selected
between two fixed mappings, `flow-light.css` and `flow-dark.css`, leaving no
room for a curated palette family.

This change keeps Light and Dark exactly as the mode and adds Theme as an
orthogonal dimension. `flow.themePreset` selects the original `"flow"` palette
or one of ten hand-tuned themes from `text_editor_theme_palettes.md`, each
with a Day (Light) and Night (Dark) mapping. The companion placemat
`flow-themes-placemat.html` shows all twenty palettes against the same Flow
editor composition. Every document/panel Flow webview shares one Flow status
bar carrying a quick theme picker, a single sun/moon Light/Dark toggle and the
host status items (Graph, Writing, Updates, Done flash).

## Frame requirements

### cupertino-crisp — Cupertino Crisp

Mockup frame: `cupertino-crisp` — Cupertino Crisp (Apple-inspired).

Required elements from the mockup:

- Light core palette matches spec: Canvas #FFFFFF, Surface #F5F5F7, Border #E5E5EA, Text #1D1D1F, Muted #86868B, Accent #0071E3.
- Dark core palette matches spec: Canvas #1C1C1E, Surface #2C2C2E, Border #38383A, Text #F5F5F7, Muted #98989D, Accent #0A84FF.
- Light and Dark on-accent and text accent pairs pass 4.5:1; production captions use an accessible muted ink derived from #86868B / #98989D.
- Production editor screenshot shows the Light and Dark palettes on headings, body, link, quote, inline code, code syntax, task check and table with `data-theme-preset="cupertino-crisp"`.

Production mapping and design decisions: Generated `theme-cupertino-crisp.css`
maps the catalog's Canvas/Surface/Border/Text/Muted/Accent tokens and cool
syntax palette for Light and Dark under `[data-theme][data-theme-preset]`;
accent text is accessible `#0168D0` in Light and `#3599FE` in Dark; solid
action fills pair `--color-accent-solid` with white on-accent ink.

### executive-navy — Executive Navy

Mockup frame: `executive-navy` — Executive Navy (McKinsey-inspired).

Required elements from the mockup:

- Light core palette matches spec: Canvas #F8F9FA, Surface #EDF1F5, Border #D8E0E8, Text #051C2C, Muted #52606D, Accent #2251FF.
- Dark core palette matches spec: Canvas #051C2C, Surface #0A2A40, Border #163E59, Text #F0F4F8, Muted #829AB1, Accent #4D7CFF.
- Light and Dark on-accent and text accent pairs pass 4.5:1; production captions use an accessible muted ink derived from #52606D / #829AB1.
- Production editor screenshot shows the Light and Dark palettes on headings, body, link, quote, inline code, code syntax, task check and table with `data-theme-preset="executive-navy"`.

Production mapping and design decisions: Generated `theme-executive-navy.css`
maps the six base tokens, cool navy syntax palette and accessible accent inks
(`#2150FF` Light, `#628CFE` Dark) with white on-accent ink for both modes.

### warm-editorial — Warm Editorial

Mockup frame: `warm-editorial` — Warm Editorial (Rose / Anthropic-inspired).

Required elements from the mockup:

- Light core palette matches spec: Canvas #FAF7F5, Surface #F2ECE7, Border #E4DBD3, Text #2C2A29, Muted #7A726D, Accent #C86D51.
- Dark core palette matches spec: Canvas #1E1B1A, Surface #292524, Border #3A3432, Text #EAE3DD, Muted #9E938C, Accent #E0896E.
- Warm Editorial Light uses #965743 for accent text (#C86D51 stays on fills and rules); both modes use #FFFFFF on-accent ink on the solid action fill, all >= 4.5:1.
- Production editor screenshot shows the Light and Dark palettes on headings, body, link, quote, inline code, code syntax, task check and table with `data-theme-preset="warm-editorial"`.

Production mapping and design decisions: Generated `theme-warm-editorial.css`
keeps raw `#C86D51` / `#E0896E` on palette fills and rules, derives accessible
`--color-accent-text` inks, pairs the dark solid action fill with `#FFFFFF`
on-accent ink, and tunes the warm syntax palette for both modes.

### obsidian-craft — Obsidian Craft

Mockup frame: `obsidian-craft` — Obsidian Craft (Linear-inspired).

Required elements from the mockup:

- Light core palette matches spec: Canvas #FAFAFA, Surface #F0F1F4, Border #E2E4E9, Text #18191D, Muted #6C707E, Accent #5E6AD2.
- Dark core palette matches spec: Canvas #0F1012, Surface #18191D, Border #272930, Text #E2E4E9, Muted #8A8F9E, Accent #737FE6.
- Light and Dark on-accent and text accent pairs pass 4.5:1; production captions use an accessible muted ink derived from #6C707E / #8A8F9E.
- Production editor screenshot shows the Light and Dark palettes on headings, body, link, quote, inline code, code syntax, task check and table with `data-theme-preset="obsidian-craft"`.

Production mapping and design decisions: Generated `theme-obsidian-craft.css`
maps indigo tokens, accessible `#525EC4` / `#737FE6` accent inks, white
on-accent ink on the solid action fill and precision-cool syntax colours.

### nordic-paper — Nordic Paper

Mockup frame: `nordic-paper` — Nordic Paper (Notion / iA Writer-inspired).

Required elements from the mockup:

- Light core palette matches spec: Canvas #F7F6F3, Surface #EFECE6, Border #E3DFD7, Text #37352F, Muted #787774, Accent #2EAADC.
- Dark core palette matches spec: Canvas #191919, Surface #222222, Border #303030, Text #D4D4D4, Muted #8A8A8A, Accent #45B8E8.
- Nordic Paper Light uses #316F85 accent text (#2EAADC stays on fills/rules); the solid action fill uses #FFFFFF on-accent ink, all >= 4.5:1 for text.
- Production editor screenshot shows the Light and Dark palettes on headings, body, link, quote, inline code, code syntax, task check and table with `data-theme-preset="nordic-paper"`.

Production mapping and design decisions: Generated `theme-nordic-paper.css`
keeps raw cerulean/sky accents on palette fills and rules, uses `#316F85`
Light accent text and white on-accent ink on the solid action fill, and maps
paper syntax colours.

### fintech-slate — Fintech Slate

Mockup frame: `fintech-slate` — Fintech Slate (Stripe-inspired).

Required elements from the mockup:

- Light core palette matches spec: Canvas #F6F9FC, Surface #EBF1F6, Border #D8E2EC, Text #0A2540, Muted #425466, Accent #635BFF.
- Dark core palette matches spec: Canvas #0A2540, Surface #113254, Border #1E466E, Text #F6F9FC, Muted #8FA6BC, Accent #7A73FF.
- Accent text is #534EEF in Light and #948FFE in Dark with #FFFFFF on-accent ink; all text and syntax pairs pass 4.5:1.
- Production editor screenshot shows the Light and Dark palettes on headings, body, link, quote, inline code, code syntax, task check and table with `data-theme-preset="fintech-slate"`.

Production mapping and design decisions: Generated `theme-fintech-slate.css`
maps deep-slate/cool-cloud surfaces, blurple raw accents, accessible text
accents, accessible on-accent inks and technical syntax colours.

### monochrome-void — Monochrome Void

Mockup frame: `monochrome-void` — Monochrome Void (Vercel-inspired).

Required elements from the mockup:

- Light core palette matches spec: Canvas #FFFFFF, Surface #F4F4F5, Border #E4E4E7, Text #09090B, Muted #71717A, Accent #0070F3.
- Dark core palette matches spec: Canvas #000000, Surface #111111, Border #262626, Text #EDEDED, Muted #888888, Accent #3291FF.
- Light and Dark on-accent and text accent pairs pass 4.5:1; production captions use an accessible muted ink derived from #71717A / #888888.
- Production editor screenshot shows the Light and Dark palettes on headings, body, link, quote, inline code, code syntax, task check and table with `data-theme-preset="monochrome-void"`.

Production mapping and design decisions: Generated `theme-monochrome-void.css`
maps pure white/pitch black canvases, `#0165DB` / `#3291FF` accessible accent
inks, `#FFFFFF` on-accent ink and stark high-contrast syntax colours.

### emerald-strategy — Emerald Strategy

Mockup frame: `emerald-strategy` — Emerald Strategy (BCG-inspired).

Required elements from the mockup:

- Light core palette matches spec: Canvas #FFFFFF, Surface #F2F6F4, Border #DCE6E1, Text #1F2937, Muted #5C6B64, Accent #005B41.
- Dark core palette matches spec: Canvas #0D1B17, Surface #142923, Border #224037, Text #ECF3F0, Muted #88A096, Accent #10B981.
- The solid action fill uses #FFFFFF on-accent ink; all text, accent and syntax pairs pass 4.5:1 in both modes.
- Production editor screenshot shows the Light and Dark palettes on headings, body, link, quote, inline code, code syntax, task check and table with `data-theme-preset="emerald-strategy"`.

Production mapping and design decisions: Generated `theme-emerald-strategy.css`
maps forest/pine surfaces, emerald raw accents, white on-accent ink on the
solid action fill and analytical syntax colours.

### rose-lumiere — Rosé Lumière

Mockup frame: `rose-lumiere` — Rosé Lumière (Editorial Blush & Champagne).

Required elements from the mockup:

- Light core palette matches spec: Canvas #FCF8F8, Surface #F5ECEE, Border #E8D8DC, Text #2E1F24, Muted #7E686F, Accent #C95D76.
- Dark core palette matches spec: Canvas #1B1416, Surface #261C1F, Border #3B2B30, Text #F4EBEF, Muted #A38B93, Accent #E87A93.
- Rosé Lumière Light uses #9C4A61 for accent text (#C95D76 stays on fills and rules) and both modes use #FFFFFF on-accent ink on the solid action fill, all >= 4.5:1.
- Production editor screenshot shows the Light and Dark palettes on headings, body, link, quote, inline code, code syntax, task check and table with `data-theme-preset="rose-lumiere"`.

Production mapping and design decisions: Generated `theme-rose-lumiere.css`
maps petal-alabaster/velvet-plum surfaces, dusty rosé raw accents, accessible
accent inks and a warm editorial syntax palette.

### lavender-atelier — Lavender Atelier

Mockup frame: `lavender-atelier` — Lavender Atelier (Botanical Lilac & Pearl).

Required elements from the mockup:

- Light core palette matches spec: Canvas #FAF8FC, Surface #F1ECF7, Border #E1D8EB, Text #241E30, Muted #6E6580, Accent #8A5CF5.
- Dark core palette matches spec: Canvas #16141C, Surface #201D29, Border #322D40, Text #ECE8F4, Muted #968CA8, Accent #A78BFA.
- Lavender Atelier Light uses #6E46D4 for accent text (#8A5CF5 stays on fills and rules) and both modes use #FFFFFF on-accent ink on the solid action fill, all >= 4.5:1.
- Production editor screenshot shows the Light and Dark palettes on headings, body, link, quote, inline code, code syntax, task check and table with `data-theme-preset="lavender-atelier"`.

Production mapping and design decisions: Generated `theme-lavender-atelier.css`
maps pearl-lilac/midnight-aubergine surfaces, orchid-violet raw accents,
accessible accent inks and a cool botanical syntax palette.

### theme-switcher — Status-bar theme switcher

Mockup frame: `theme-switcher` — Status-bar theme switcher.

Required elements from the mockup:

- One shared Flow status bar renders on every document/panel webview (Markdown editor, Office, PDF, spreadsheet, diagram viewer, BPMN, drawing, HTML outline, Graph and `.ofk` file editor) with a Theme button showing the current theme name and palette icon, one single sun/moon toggle button for Light/Dark (showing the next mode), and the moved host Graph/Writing/Updates/Done status items.
- Clicking Theme opens a two-column popover above the status bar with all 11 cards (Flow plus the 10 curated themes), each showing the theme name and four live swatches for Canvas, Surface, Accent and Text in the active mode; the active card is marked with a check and accent border.
- Choosing a card applies `flow.themePreset` and closes the popover; clicking the mode toggle applies `flow.theme` and swaps its sun/moon icon and accessible label; both persist through the existing `updateSetting` path and every surface follows host theme broadcasts.
- The popover supports arrow keys, Home/End, Escape and outside-click dismissal with focus returning to the Theme button. The production screenshot `specs/001-themes/acceptance/themes/theme-switcher.png` shows the open grid in Light with Rosé Lumière active and the shared status bar items, and the Playwright check verifies the Dark swatches and single mode toggle.

Production mapping and design decisions: `src/webview/shared/flowStatusbar.ts`
builds the shared bar from `FLOW_THEME_PICKER_OPTIONS` and `createPopover`,
with `components/FlowStatusbar.tsx` mounting it for React `PanelShell`; the
panel shell, editor, Office, PDF, spreadsheet, diagram viewer, BPMN, drawing,
HTML outline, Graph and `.ofk` surfaces mount it, while its styles live in
`shared/ui/flow-statusbar.css`.

## Decisions

- `flow.theme` stays `"light" | "dark"`; `flow.themePreset` is a string enum
  defaulting to `"flow"` plus the ten curated ids. `"flow"` emits no CSS
  overrides, so existing users keep the original look and no migration is
  needed.
- `src/shared/flowThemePresets.ts` is the source of truth for ids, labels,
  vibes, base tokens, accessible accent inks, on-accent inks, code block
  backgrounds and syntax palettes, plus `FLOW_THEME_PICKER_OPTIONS` with the
  preview swatches for Flow and the curated themes. `scripts/generate-theme-presets.js` emits
  the ten `src/webview/shared/themes/theme-<id>.css` files; `--check` guards
  drift and a Jest parity test runs it.
- Generated selectors are
  `[data-theme="light"][data-theme-preset="<id>"]` and
  `[data-theme="dark"][data-theme-preset="<id>"]`, imported after the base
  Flow themes and before `vscode.css`.
- `flow-light.css` / `flow-dark.css` add `--color-accent-text`,
  `--color-accent-text-hover`, `--color-accent-solid`,
  `--color-accent-solid-hover`, `--color-danger-solid` and
  `--color-fg-on-danger`. Solid action fills pair white
  `--color-fg-on-accent` with the theme's `--color-accent-solid` (and hover),
  and white `--color-fg-on-danger` with `--color-danger-solid`; standalone
  accent text uses the accessible text tokens, fills/rules and selection use
  raw `--color-accent`. Focus uses `--color-accent-text`, muted/subtle and
  placeholder inks clear 4.5:1 on every text surface, and status inks clear
  4.5:1 on themed surfaces. The generator tunes subtle/selected tints and
  syntax colours per preset; contrast tests cover body, muted, subtle,
  placeholder, link, accent text, accent text on tints, on-accent rest/hover,
  on-danger, switch-track, focus 3:1, status and code pairs (extended by spec
  204-theme-contrast).
- Host HTML shells render `data-theme-preset` on `<html>` and `<body>` through
  `flowHtmlAttrs(theme, preset)` / `flowBodyThemeAttr(theme, preset)`.
  `applyFlowTheme(theme, preset?)` sets both attributes and emits
  `{ theme, preset }`; `initFlowTheme` preserves the host-rendered preset and
  follows `FLOW_THEME_UPDATE` messages; unknown values fall back to `"flow"`.
  `broadcastFlowTheme` and the `flowTheme` activator cover `flow.theme`,
  `flow.themeOverride` and `flow.themePreset`.
- Settings → Editor → Appearance shows a Theme select built from the shared
  catalog followed by the Light / Dark mode select. The Settings snapshot
  normalizes `themePreset`, and `SETTINGS_UPDATE` carries it to the editor.
- One shared Flow status bar component exposes the same two dimensions
  directly on every document/panel surface: a Theme button opens a two-column
  card grid with four live palette swatches from `FLOW_THEME_PICKER_OPTIONS`,
  and a single sun/moon button toggles Light/Dark. Changes apply immediately
  through `applyFlowTheme` and persist through `UPDATE_SETTING` for
  `flow.themePreset` or `flow.theme`; every host provider calls
  `handleFlowChromeMessage` for status requests, theme keys and allow-listed
  status commands. No native VS Code status bar item is created: Graph,
  Writing, Updates and the Done flash render once in this shared Flow status
  bar, so broken links and words are no longer duplicated. Settings, Skills
  Library and Flow Home keep their own chrome; the OpenFlowKit canvas keeps its
  third-party top bar.
- The graph canvas stays always dark (via `--graph-*` tokens) while its panel
  chrome and status bar follow the Flow theme/preset; exports, Mermaid presets,
  presentation backdrops and embedded third-party viewer interiors are
  unchanged. The decision is recorded in ADR 0004 and ADR 0017.

## Behaviour

| Trigger | Result |
| --- | --- |
| `flow.themePreset` changes | Host broadcasts `{ theme, preset }`; every registered Flow webview sets `data-theme-preset` on `<html>` and `<body>` live. |
| `flow.theme` changes | Broadcast keeps the active preset and switches only Light/Dark. |
| Invalid stored preset or hostile message preset | Host, HTML attrs, webview applier and broadcaster narrow the value to `"flow"`. |
| Message has invalid theme | The whole theme update is ignored; mode and preset stay as they were. |
| First paint | Host shells include both `data-theme` and `data-theme-preset`; webviews read the rendered preset before applying. |
| Preset `"flow"` | Base `flow-light.css` / `flow-dark.css` mappings apply unchanged. |
| Flow Home with source `vscode` | VS Code-sourced surfaces stay VS Code-styled; Flow accents and fills follow the preset. Source `flow` uses the full preset. |
| Status-bar theme card clicked | Applies the chosen preset immediately, closes the popover and emits `updateSetting` for `flow.themePreset`. |
| Status-bar sun/moon toggle clicked | Applies the other mode immediately, swaps the single button's icon/label, and persists `flow.theme`; the current preset stays. |
| Status-bar picker dismissed | Escape, Tab or an outside press closes it; Escape and selection return focus to the Theme button. |
| Shared status bar mounted on any covered surface | Sends `FLOW_STATUS_REQUEST`; the host broadcasts the Graph/Writing/Updates/Done snapshot over `FLOW_STATUS_UPDATE` and renders it once. |
| npm run generate:theme-presets | Rewrites the ten generated theme CSS files from the shared catalog. |

## Design

- The placemat reuses Flow's editor composition — title bar, ribbon, paper
  card, meta chip and stats, prose, accent quote, code block, task list and
  status bar — for all ten themes in Light and Dark.
- The shared status-bar Theme button uses the palette icon, the current theme
  name and shared status-item styling; the single mode toggle reuses shared
  status-item sizing and swaps its sun/moon icon and accessible label. The
  popover reuses `createPopover`
  with a two-column grid of cards; each card shows a four-part Canvas / Surface
  / Accent / Text swatch strip tinted from the active mode, the theme name,
  and a check mark plus accent border when active.
- Mapping: Canvas → paper (`--color-bg`, `--editor-bg`), Surface → sidebar,
  workspace and toolbar (`--color-bg-sidebar`), Border → dividers and controls,
  Text → body/headings, Muted → captions and status, Accent → primary action,
  active controls, quote rule, selection and checks.
- Derived tokens: raised/button surfaces mix Surface and Canvas; hover,
  selected, active, drag-over and subtle washes derive from Surface/Accent;
  `--color-fg-link`, `--color-accent-text` and `--syntax-heading` use accessible
  accents; code and syntax tokens use each mode's hand-tuned palette; status
  semantics, alerts, named text colours, search and panel tints keep the base
  Flow mappings.

## Out of scope

- Changing Light/Dark defaults, following the VS Code theme or adding `auto`.
- Theming export files (PDF, HTML, DOCX, PPTX), presentation backdrops,
  Mermaid colour schemes, embedded diagram viewers or the graph canvas.
- Per-preset typography, spacing, radii, motion or user-imported presets.
- Replacing or removing the original `"flow"` palette.
- Adding the Flow status bar footer to Settings, Skills Library or Flow Home, adding it inside the embedded OpenFlowKit canvas, or adding hover-to-preview without a click.

## Testing

- `src/__tests__/shared/flowThemePresets.test.ts`: catalog/registry/editor-page
  parity, generator `--check`, generated token coverage and 4.5:1/3:1 contrast
  pairs for body, muted, subtle, placeholder, link, accent text/tints,
  on-accent rest/hover, on-danger, status, focus and syntax tokens in both
  modes plus Flow Light/Dark (spec 204-theme-contrast).
- `src/__tests__/webview/tokenLayers.test.ts`: import order, selector scope,
  token coverage and layer discipline for all ten generated files.
- Shared/webview/host tests for attrs, applier, broadcaster, activator,
  settings snapshot, editor page options and HTML shell integration.
- `src/__tests__/webview/chrome/editorChrome.test.ts`: shared status-bar theme
  label, swatch grid, card selection, single sun/moon toggle, host status item
  rendering/commands, arrow/Home/End keys, Escape/outside dismissal, focus
  return and `updateSetting` payloads.
- `src/__tests__/architecture/webviewSurfaceChrome.test.ts`: classifies every
  webview build entry, checks covered surfaces init Flow theme, mount the shared
  status bar and route the host chrome bridge, and bans duplicate statusbar
  stylesheets.
- `src/__tests__/playwright/themes.spec.ts`: production editor harness checks
  all ten presets in Light and Dark and writes fresh screenshots to
  `specs/001-themes/acceptance/themes/<id>.png`; the theme-switcher harness checks the
  status-bar picker in both modes and writes `theme-switcher.png`.
- `npm run acceptance:verify -- specs/001-themes/acceptance/themes.md`, `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `specs/001-themes/text_editor_theme_palettes.md` | Supplied ten-theme palette source. |
| `specs/001-themes/flow-themes-placemat.html` | Visual placemat of all ten themes in Light and Dark. |
| `src/shared/flowThemePresets.ts` | Shared preset catalog, types, base/syntax tokens, picker preview options and narrowing. |
| `scripts/generate-theme-presets.js` | Generator for the ten preset CSS files and `--check`. |
| `src/webview/shared/themes/theme-*.css` | Generated preset overrides for Light and Dark. |
| `src/webview/shared/tokens.css` | Imports the generated preset layers in theme order. |
| `src/webview/shared/themes/flow-light.css`, `flow-dark.css` | Add `--color-accent-text` and `--color-accent-text-hover` defaults. |
| `src/webview/**/*.css` | Standalone accent text uses the accessible text tokens. |
| `src/shared/flowThemeHtml.ts`, `src/shared/messageTypes.ts`, `src/shared/payloads/settingsPayloads.ts` | Preset HTML attrs, message payload and settings payload field. |
| `src/webview/shared/flowTheme.ts`, `src/webview/webviewSettings.ts` | Apply mode and preset; preserve host-rendered preset; live updates. |
| `src/config/settingsRegistry.ts`, `src/config/extensionConfig.ts` | `flow.themePreset` schema, enum, default, typed getter and normalization. |
| `src/services/flowThemeBroadcaster.ts`, `src/features/activation/flowTheme.ts` | Broadcast and watch mode + preset changes. |
| `src/editor/**`, `src/features/**` HTML shell and call-site updates | Render `{ theme, themePreset }` into initial HTML; pass preset through panel builders. |
| `src/webview/settings/pages/editorPage.ts`, `src/editor/handlers/settings/coreSettingsHandler.ts` | Appearance Theme picker and normalized Settings snapshot. |
| `package.json`, `harness/docs/DESIGN-TOKENS.md` | Generated settings schema and design-token tables. |
| `docs/adr/0004-design-system-and-themes.md`, `docs/adr/README.md`, `harness/docs/DESIGN.md` | Decision record and updated design guidance. |
| `src/webview/shared/flowStatusbar.ts`, `src/webview/components/FlowStatusbar.tsx`, `src/webview/shared/ui/flow-statusbar.css` | Shared Flow status bar: host status items, Theme button, single sun/moon toggle, swatch-card popover and surface slots. |
| `src/editor/flowChromeBridge.ts`, `src/editor/handlers/flowChromeHandler.ts` | Host bridge for status requests, theme settings and status-command clicks on all covered surfaces. |
| `src/webview/chrome/editorStatusbar.ts`, `src/webview/core/uiDomPanels.ts`, `src/webview/components/PanelShell.tsx`, `src/webview/office-panel/officeChrome.ts`, `src/webview/features/ofkFileEditor.ts` | Surface mounts for the shared status bar (editor, PanelShell surfaces, Office and `.ofk`). |
| `src/__tests__/**`, `src/__tests__/playwright/harness/themes.html`, `src/__tests__/playwright/harness/theme-switcher.html`, `src/__tests__/playwright/harness/theme-switcher-harness.ts`, `specs/001-themes/acceptance/themes*` | Unit, integration, Playwright coverage and acceptance evidence. |
