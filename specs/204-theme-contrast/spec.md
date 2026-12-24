# Feature Specification: theme-contrast

**Mockup**: `specs/204-theme-contrast/theme-contrast-mockup.html`
**Spec**: `204-theme-contrast`
**Created**: 2026-12-22
**Status**: Implemented (2026-12-22)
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

The ten curated themes and Flow Light/Dark derived colours too narrowly: the
old test checked accent text and code tokens against canvas/sidebar/raised
only. Primary buttons in the warm/pastel Light themes put near-black ink on
mid-dark accent fills (Warm Editorial `#2B1510` on `#C86D51` 4.73:1, falling
to 3.75:1 on hover; Rosé Lumière 4.75 → 3.74; Lavender Atelier 4.56 → 3.61;
Nordic Paper 5.04 → 3.93), while Flow Dark and danger-solid buttons put white
on light fills. Placeholder text (2.16–3.43:1), subtle captions, selected
accents, info chips, the switch thumb, focus rings and inherited status colours
also missed 4.5:1 or 3:1 on themed surfaces.

The owner confirmed white text on solid buttons in Light and Dark, Flow
Light/Dark included, and allowed palette changes where that is the right place
(2026-12-22).

## Frame requirements

### theme-controls — Theme control contrast

Mockup frame: `theme-controls` (Light).

- White text on the solid action primary button (`Primary action`), with a
  legible hover/darkened fill and at least 4.5:1.
- Secondary button uses the themed controls surface and primary ink at 4.5:1.
- Destructive solid button (`Delete permanently`) uses its own solid danger
  fill and white on-danger ink at 4.5:1, not the theme's accent ink.
- Input label `Note title` and placeholder `Untitled note` are readable at
  4.5:1 on the input surface.
- `Enabled switch` (checked) and off switch tracks/thumb clear 3:1; the off
  track uses the shared neutral switch track, not the accent ink.
- Info, warning and selected chips use accessible status/accent text on their
  tinted backgrounds.

Production mapping and design decisions: The Light and Dark controls render
through the production shared components (`createButton`, `createInput`,
`createField`, `createSwitch`, `createChip`) in
`src/__tests__/playwright/harness/theme-controls-harness.ts` with Warm
Editorial applied; the screenshot is captured by `themes.spec.ts` from the real
compiled `webview.css`.

### theme-controls-dark — Dark theme control contrast

Mockup frame: `theme-controls-dark` (Dark).

- Same control set in Dark mode: white text on the dark solid accent fill
  (`Primary action` clears 4.5:1 in rest and hover).
- Secondary, danger, input/placeholder, checked and off switches and chips
  clear 4.5:1 for text and 3:1 for control shapes against the dark surfaces.
- Dark status and accent inks use the theme's bright text ink, while solid
  action surfaces use the darkened solid accent pair with white ink.

Production mapping and design decisions: Same production components and
harness with `data-theme="dark"` and Warm Editorial Dark; screenshot at
`specs/204-theme-contrast/acceptance/theme-contrast/theme-controls-dark.png`.

## Decisions

- Add `accentSolid` to the shared theme catalog and generate
  `--color-accent-solid` / `--color-accent-solid-hover` per preset; keep raw
  `--color-accent` for palette swatches, decorative rules and selection tints.
  `--color-fg-on-accent` is `#FFFFFF` for every preset mode and Flow; Flow
  Light keeps blue-600 solid and Flow Dark uses blue-600 (`#1F64FD` hover)
  instead of the light blue link accent.
- Action surfaces use the solid pair: primary buttons, checkboxes, radios,
  switches, task checks, dialog primary/danger buttons, brand marks, link
  dialog selected mode, presentation marks, block-gap plus, form/dmn vendor
  `--bio-primary` mappings and control indicators.
- Derive accent text with extra margin: `accentInk` tuned where needed; selected
  tint 10% and accent-subtle 8%; focus uses accessible accent ink (3:1 on
  themed surfaces). Flow Light uses blue-650 for accent text/links.
- Muted/subtle/placeholder mixes raised to 0.68/0.74/0.76 (Flow uses neutral
  700/650 and night 350) so every text/status pair on canvas, sidebar, raised,
  selected, subtle, hover, button and controls clears 4.5:1.
- `--tone-info-fg` uses `--color-accent-text`; status inks use accessible
  light shades (red-700/green-700/yellow-700) and a separate
  `--color-danger-solid` / `--color-fg-on-danger` pair; switch off-track is a
  shared 3:1-safe neutral (`--color-switch-track-off`).
- Component fixes: link dialog, presentation/office/focus brand marks and DMN
  primary text use on-accent/white; vendor form links keep accent text; the
  theme picker card border/pressed controls use solid accent; focus outlines
  use `--focus-ring`; raw accent remains only on decorative rules/fills.
- `src/__tests__/shared/flowThemePresets.test.ts` expands its contrast matrix
  to every text/surface pair, placeholder, on-accent rest+hover, focus 3:1,
  switch track 3:1, status inks, on-danger, and code tokens for all ten
  presets in both modes plus Flow Light/Dark.

## Behaviour

| Trigger | Result |
| --- | --- |
| Any preset or Flow Light/Dark | Primary and danger solid buttons render white text on the solid accent/danger pair; hover keeps >=4.5:1. |
| Input empty | Placeholder uses accessible placeholder ink on the input surface. |
| Switch checked/unchecked | Checked track uses solid accent; off track uses the neutral switch track; white thumb clears 3:1 on both. |
| Focused button/control | Focus ring uses the accessible accent ink and clears 3:1 against canvas, sidebar and raised surfaces. |
| Theme selected in picker | Active card uses selected tint plus solid accent border and accessible accent check. |
| `npm run generate:theme-presets` | Emits `--color-accent-solid` and `--color-accent-solid-hover` with the rest of the preset tokens; `--check` guards drift. |

## Design

The mockup uses Warm Editorial colours for the control sheet; the production
sheet is built from the shared UI components and follows every preset/mode
through tokens only. No new layout or component pattern is introduced; only
token roles and the visual values they resolve to change.

## Out of scope

- Graph canvas, exports, Mermaid presets, presentation backdrops and embedded
  third-party viewer interiors.
- New themes, typography, spacing or layout changes.
- Rewriting the supplied palette's raw Canvas/Surface/Border/Text/Muted/Accent
  values (the derived action/text tokens now carry contrast safety).

## Testing

- Layer 1: `npm test -- src/__tests__/shared/flowThemePresets.test.ts` and
  `src/__tests__/webview/tokenLayers.test.ts` prove the catalogue, generated
  CSS, token layer coverage and full contrast matrix for every preset and Flow
  Light/Dark.
- Layer 2: `npx playwright test src/__tests__/playwright/themes.spec.ts`
  captures the production editor screenshots and the new theme controls
  screenshots, and asserts computed control contrast in the real browser.
- `npm run acceptance:verify -- specs/204-theme-contrast/acceptance/theme-contrast.md`
  and `npm run acceptance:verify -- specs/001-themes/acceptance/themes.md`
  record fresh screenshots and surface hashes after the palette-derived token
  changes.
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `src/shared/flowThemePresets.ts` | Add `accentSolid`, tune accent inks and set white on-accent ink. |
| `scripts/generate-theme-presets.js` | Emit solid tokens and tuned derived ink/tint values. |
| `src/webview/shared/themes/theme-*.css` | Regenerated preset CSS. |
| `src/webview/shared/tokens/primitives.css` | Accessible status/solid ramp steps and neutral/night ink steps. |
| `src/webview/shared/themes/flow-light.css`, `flow-dark.css` | Flow solid/danger/switch/focus/text tokens and accessible status inks. |
| `src/webview/shared/tokens/components.css` | Map primary/danger/tone/selected-chip tokens to the solid and accessible roles. |
| `src/webview/**` shared UI and feature CSS | Route action fills, focus outlines, status/switch/placeholder-related surfaces to the right tokens. |
| `src/webview/form-panel/form-dark.css`, `src/webview/extensions/formEmbed.css`, `src/webview/dmn-panel/dmn-dark.css` | Vendor `--bio-primary` and on-primary mapping fixes; DMN selection outline uses solid accent. |
| `src/webview/extensions/images.css` | Image resize hover handle uses the solid accent hover token. |
| `src/__tests__/shared/flowThemePresets.test.ts` | Expanded contrast contract for presets and Flow Light/Dark. |
| `src/__tests__/playwright/themes.spec.ts`, `src/__tests__/playwright/harness/theme-controls.html`, `theme-controls-harness.ts` | Production control acceptance screenshots and computed contrast checks. |
| `scripts/build-playwright-harness.js` | Bundle the theme controls harness. |
| `harness/docs/DESIGN.md`, `harness/docs/DESIGN-TOKENS.md`, `docs/adr/0004-design-system-and-themes.md` | Document token roles, generated tables and the decision. |
| `specs/001-themes/spec.md`, `specs/001-themes/acceptance/themes.md` | Keep the original theme acceptance claims accurate after the contrast corrections. |
