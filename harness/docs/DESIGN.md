# Design language — Flow

> **What it should look and feel like**, and how user-facing feedback behaves.
> **Read when:** adding or changing any colour, spacing, type, radius, z-index,
> icon, dialog, menu, copy or user-facing feedback. Then the `flow-ui` skill
> (`.agents/skills/flow-ui/SKILL.md`) as the checklist.
>
> Token values live in `src/webview/shared/tokens.css` and the layer files it
> imports (`tokens/`, `themes/`); the generated value tables are in
> [DESIGN-TOKENS.md](DESIGN-TOKENS.md) (look up, don't pre-load). This document
> is intent, usage and rules. Section numbers are stable: ADR 0004, the lint
> scripts and source comments cite §7, §8.1, §9. Don't renumber.

**Sections:**
[1. Principles — the Flow look](#1-principles--the-flow-look) ·
[2. Colors](#2-colors) ·
[3. Typography](#3-typography) ·
[4. Layout](#4-layout) ·
[5. Elevation and depth](#5-elevation-and-depth) ·
[6. Shapes](#6-shapes) ·
[7. Components](#7-components) (catalog, styling tiers, editor chrome, buttons and danger, dialogs, menus, icons, copy) ·
[8. Feedback and interaction](#8-feedback-and-interaction) (8.1 decision rule, 8.2 notification helpers, 8.3 confirmation parity, 8.4 inline status, 8.5 secret keys, 8.6 non-goals) ·
[9. Enforced rules](#9-enforced-rules)

## 1. Principles — the Flow look

Flow is a calm, document-first Markdown editor inside VS Code: warm off-white
surfaces, generous whitespace, light neutral borders. It reads like a document,
not like VS Code chrome. There is no third-party component library; every
component is built on the token system.

1. **The Flow look everywhere:** warm, quiet, document-first, on every surface.
2. **One command, one look:** an action is defined once and renders the same on every surface (ADR 0013).
3. **Familiar first, then contextual.**
4. **Predictable forms:** same footer, same validation, same states.
5. **Every state designed:** loading, empty, error, partial, success.
6. **One name, from one place:** product and feature names from `PRODUCT` (`src/shared/productIdentity.ts`, ADR 0015): "Flow", short name "Flow", workspace folder `.flow`. Sentence case, verb-first actions.
7. **Enforced by components, lint and screenshot tests**, not by memory.

**Theme (settled, product owner 2026-10-31; extended 2026-12-22 by ADR 0036).**
The Flow theme is separate from VS Code and never follows it. Light (Daylight)
is the default, dark (Night) is optional, Evening is dark UI chrome with light
editable content, and the graph canvas is always dark. Don't propose an `auto`
value, following the VS Code theme, or changing the light default. Setting
`flow.theme` chooses the mode (`light` | `evening` | `dark`) and
`flow.themePreset` chooses one of ten curated palettes (`"flow"` default
keeps the original look; ADR 0004, ADR 0036). The editor and every panel apply
both through
`src/webview/shared/flowTheme.ts` (`initFlowTheme` follows the host's
`FLOW_THEME_UPDATE`; `onFlowThemeChange` for code that re-renders; the root
`data-theme` is chrome, elements marked `data-flow-content` carry the content
theme, and floating overlays copy their origin's scope with
`applyThemeScope`); the graph panel calls
`initFlowTheme("dark", { lockToDark: true })` once. In Evening the light
content scope is the Markdown `.editor-paper` and the drawing panel's
Excalidraw widget; every other panel, dialog, toast, find bar, command palette
and Presentation Mode stays chrome. Only exception: the Flow Home sidebar
panel, whose `flow.homePanelTheme` setting defaults to `vscode`
(follow the VS Code theme via `initVsCodeTheme` and `shared/themes/vscode.css`,
surfaces, text, borders and states only; accent and button fills stay Flow) or
`flow` (the behaviour above). No other webview CSS or TS uses `--vscode-*`.
Code blocks follow the Flow theme through `--code-*` (`shared/themes/code.css`).
Preset overrides live in generated `themes/theme-*.css` files scoped to
`[data-theme][data-theme-preset]`; raw palette accent stays on `--color-accent`
tints and decorative rules, solid action fills and checked controls use
`--color-accent-solid` / `--color-accent-solid-hover` with white
`--color-fg-on-accent` (spec 204-theme-contrast), and standalone accent text
uses `--color-accent-text` and `--color-accent-text-hover`.

**Do / don't.**

| Do                                                                            | Don't                                                        |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `color: var(--color-fg)`                                                      | `color: #37352F`                                             |
| Insert link / Cancel / Remove link (danger, far left)                         | OK / Cancel with two blue buttons                            |
| Remove token (red text), then a confirm dialog whose last button is solid red | A solid red button anywhere else                             |
| `DialogSystem.openForm()` / `confirm()` and shared components                 | A new overlay, spinner, or `.xyz-btn` class                  |
| "Saved" tick for preferences; Unsaved bar for credentials                     | A Save button on a toggle                                    |
| One codicon via the icon helper                                               | Emoji or a typed glyph (check mark, warning sign) as an icon |
| Name from `productIdentity.ts`                                                | Typing a product name in a string                            |

## 2. Colors

Tokens describe purpose, not appearance; each resolves differently in Flow
light and Flow dark (`themes/flow-light.css`, `themes/flow-dark.css`, scoped to
`:root, [data-theme="light"]` and `[data-theme="dark"]`, never `body`), with
optional curated preset overrides in generated `themes/theme-*.css` files.
Components use the `--color-*` semantic tokens only, never the primitives in
`tokens/primitives.css`. Values: [DESIGN-TOKENS.md](DESIGN-TOKENS.md).

| Purpose           | Tokens                                                                                                                                                                                                                                                                                                                                    |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Surfaces          | `--color-bg` (editor, dialogs) · `--color-bg-sidebar` (sidebar, panels) · `--color-bg-raised` (cards, menus, tooltips) · `--color-bg-input` · `--color-bg-button` · `--color-bg-subtle` (inset sections) · `--color-bg-controls` (controls in dialogs) · `--color-bg-scrim` (modal backdrop)                                              |
| Text              | `--color-fg` (body, headings, labels) · `--color-fg-muted` (captions, help) · `--color-fg-subtle` (placeholders, hints) · `--color-fg-on-accent` (white ink on solid accent fills) · `--color-fg-on-danger` (white ink on solid danger fills) · `--color-fg-link` · `--color-fg-inverse`                                                                                                                                               |
| Accent and status | `--color-accent` (palette accents, active tints, rules) · `--color-accent-solid` / `--color-accent-solid-hover` (primary buttons, checked controls) · `--color-accent-text` (accent-colored text and icons) · `--color-accent-text-hover` · `--color-accent-hover` · `--color-accent-subtle` (selected background) · `--color-danger` / `--color-danger-solid` (danger text / solid destructive fill) · `--color-success` · `--color-warning` · `--accent-orange` (stale) · `--accent-purple` (AI) |
| Interaction       | `--color-hover` · `--color-selected` · `--color-active` · `--color-focus` (contrast-safe focus ring) · `--color-switch-track-off` · `--state-disabled-opacity` (opacity of disabled controls)                                                                                                                                                                                                     |
| Special palettes  | Code `--code-*` (follows the theme) · GitHub alerts `--alert-*` via `[data-alert-type]` · Graph `--graph-*` (always dark, `themes/graph.css`) · component starting values `--btn-*`, `--control-*`, `--menu-*`, `--popover-*`, `--dialog-*`, `--tone-*` (`tokens/components.css`)                                                         |

A colour you need that isn't here is a new token in a theme file first (§9).

## 3. Typography

| Role                       | Token            | Setting       | Default       |
| -------------------------- | ---------------- | ------------- | ------------- |
| UI and body                | `--font-sans`    | `fontBody`    | Inter         |
| Headings (H1–H6)           | `--font-heading` | `fontHeading` | Inter         |
| Code                       | `--font-mono`    | `fontCode`    | IBM Plex Mono |
| Serif (GitHub alerts only) | `--font-serif`   | none          | Charter       |

The settings override the tokens at runtime, so every `var(--font-sans)` follows
the user's choice. Stacks: `FONT_STACKS` in `src/webview/shared/fontStacks.ts`.

| Scale       | Values                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI type     | 11 caption, 12 label/menu, 13 body/button/input, 14 dialog title, 16 page title: `--font-size-xs`, `-sm`, `-base`, `-md`, `-lg`; off-scale names `--font-size-2xs`, `-3xs`, `-title` (15). Dialog titles: `.ui-dialog-title` (`openForm`, React `Dialog`) uses `--dialog-title-size` = `--font-size-md` (14); legacy `.dialog-title` in `core/dialogSystem.ts` uses `--font-size-title` (15) |
| Weights     | `--weight-regular` 400 (body, input values), `--weight-medium` 500 (buttons, labels, badges), `--weight-semibold` 600 (dialog titles, section headings)                                                                                                                                                                                                                                      |
| Line height | `--lh-compact` UI, `--lh-base` buttons and captions, `--lh-body` dialogs and lists, `--lh-prose` editor prose                                                                                                                                                                                                                                                                                |

**Content** (Markdown in the editor; ADR 0008):

| Part        | Rule                                                                                                                                                                                                                                                                                                                           |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Type        | Body `--content-font-size` (16px), `--lh-prose`. Headings `--font-heading` semibold: H1 2em, H2 1.5em, H3 1.25em (`--color-accent`), H4 1.1em, H5 1em, H6 0.9em muted. Space before H1–H5 `--space-32/28/24/20/16`; the heading's `margin-bottom` is the gap to its first line                                                 |
| Rhythm      | One rule, `.markdown-editor > * + *` (`editor.prose.css`), sets the space _before_ each top-level block; no block sets its own vertical margin. `--flow-space-1` 4px list items · `-2` 8px inside a card · `-3` 12px paragraphs · `-4` 16px around cards, tables, images, alerts, quotes, panels, code · `-6` 24px around `hr` |
| Embed card  | One headerless card (`shared/ui/embed-card.css`, `createEmbedCard`) for code, Mermaid, Drawing, BPMN, DMN, Spreadsheet, Form and TOC: radius 6, 1px border, no shadow; hover/focus toolbar of ghost icon buttons; shared loading, empty and error states. An SVG-exporting engine caches a preview comment; a live-render card owns its DOM (spreadsheet grid, Form) and disposes in `disposePreview` |
| Inline chip | Padding 0 4px, radius 4, 0.875em, no border, hue tint: hashtag, inline code (mono, neutral), HTML comment                                                                                                                                                                                                                      |
| Selection   | Every selectable block: `outline: 2px solid var(--color-focus); outline-offset: 2px`. No glow, pulse or permanent animation                                                                                                                                                                                                    |
| Links       | `--color-fg-link`, 1px underline at 40%, offset 2px; full underline on hover. Broken: `--color-danger`, dashed. Ambiguous (`.wikilink-ambiguous`): dotted orange. Loading: muted                                                                                                                                               |
| Colour      | Highlight `--content-highlight-bg`. Text colours `--text-color-{gray,brown,orange,yellow,green,blue,purple,pink,red}`; files keep the hex, known hex renders through the named token                                                                                                                                           |

## 4. Layout

Spacing comes from the scale only: `--space-0, 2, 4, 6, 8, 12, 16, 20, 24, 28, 32`
(the number is the pixel value).

| Use                                         | Space                       |
| ------------------------------------------- | --------------------------- |
| Icon to label, badge padding, compact lists | `--space-4`                 |
| Siblings, toolbar items, form fields        | `--space-8`                 |
| Between sections inside a panel             | `--space-12`                |
| Between major sections, card padding        | `--space-16`                |
| Dialog padding, page margins                | `--space-20` / `--space-24` |

| Element        | Rule                                                                                                        |
| -------------- | ----------------------------------------------------------------------------------------------------------- |
| Control height | `--control-h-sm` 24 compact, `--control-h-md` 28 default, `--control-h-lg` 32 large                         |
| Dialog width   | `size` of `DialogSystem.openForm`: `sm` 360px, `md` 480px, `lg` 720px (`shared/ui/dialog.css`)              |
| Table cells    | `--table-cell-padding`, `--table-line-height`                                                               |
| Editor         | Fills its VS Code panel; the toolbar is fixed at the top (`--z-sticky`) and the document scrolls beneath it |

## 5. Elevation and depth

| Token      | Use                            |
| ---------- | ------------------------------ |
| `--elev-0` | Border only, no shadow         |
| `--elev-1` | Menus, tooltips, popover cards |
| `--elev-2` | Floating bars and panels       |
| `--elev-3` | Dialogs                        |

Dark mode changes only `--shadow-color`. Never write a literal `box-shadow`.

Global stacking uses the z-index ladder, lowest to highest. Local stacking inside
a component (handles, resize grips) may use raw -1, 0, 1 or `auto`; any other raw
value fails `lint:css` (`literal-z-index`; `z-index` for values >= 100).

| Token                                                 | Layer                                                                        |
| ----------------------------------------------------- | ---------------------------------------------------------------------------- |
| `--z-sticky`                                          | Fixed toolbar chrome                                                         |
| `--z-editor-overlay`                                  | In-editor overlays (diff view, property dropdowns)                           |
| `--z-menu`                                            | Dropdowns, context menus, TOC panel                                          |
| `--z-popover`                                         | Floating panels (find/replace, link dialog)                                  |
| `--z-command`                                         | Slash menu, context submenus                                                 |
| `--z-dialog`, `--z-dialog-elevated`, `--z-dialog-top` | Modal dialogs; a dialog over a dialog; colour picker and reference popover   |
| `--z-floating`                                        | Floating selection bar                                                       |
| `--z-modal`                                           | Full-screen modal overlays                                                   |
| `--z-tooltip`                                         | Tooltips, small overlays, icon picker (it opens inside `--z-modal` Settings) |
| `--z-system`                                          | Link popover, above everything                                               |

## 6. Shapes

| Token           | Use                                                                      |
| --------------- | ------------------------------------------------------------------------ |
| `--r-sm` (4)    | Controls: buttons, inputs, selects, toolbar items, chips                 |
| `--r-md` (6)    | Menus, cards, tooltips, panels                                           |
| `--r-lg` (8)    | Dialogs, popovers, floating bars                                         |
| `--r-full`      | Pills, status badges, round icon buttons                                 |
| `--ui-radius-*` | Named off-scale values kept for existing surfaces; don't use in new code |

## 7. Components

**How to build UI** (ADR [0006](../../docs/adr/0006-webview-ui-construction.md)):
React surfaces import from
`src/webview/components/`; imperative surfaces (node views, feature modules)
use the DOM builders in `src/webview/core/uiDom*.ts`; dialogs go through
`DialogSystem.openForm` / `confirm`. All share one stylesheet set,
`src/webview/shared/ui/*.css`, with flat `ui-*` class names (no BEM).
`innerHTML` only through an escaping template helper. Recipe:
[RECIPES.md](RECIPES.md) § React or DOM component.

### Shared component catalog

| Component            | React                                                                              | DOM builder                                                                                                                                            | Notes                                                                                                                                                                                                                                                                                              |
| -------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Button               | `Button`                                                                           | `createButton` (`core/uiDomButtons.ts`)                                                                                                                | `variant` primary / secondary / ghost / danger, `size`, `loading`, `disabledReason`; `solid` only for a destructive final confirm. `core/dialogFormControls.ts` `createButton` is a dialog-internal adapter over it (maps `danger-solid`), used only by `dialogForm.ts`; don't import it elsewhere |
| Icon button, icon    | `IconButton`, `Icon`                                                               | `createIconButton`, `createIcon`                                                                                                                       | codicons at 12 / 14 / 16 / 20; gap icons in `icons/gapIcons.ts`                                                                                                                                                                                                                                    |
| Badge, chip, spinner | `Badge`, `Chip`, `Spinner`                                                         | `createChip`, `createSpinner`                                                                                                                          | tone `neutral` / `info` / `success` / `warning` / `danger` / `accent`; chip `selected`, `onRemove` (x button with aria-label)                                                                                                                                                                      |
| Field                | `Field`, `Input`, `Select`, `Textarea`, `NumberInput`                              | `core/uiDomFields.ts` (`createNumberInput`, `readNumberInput`)                                                                                         | label, hint, error, required; number: `min` / `max` / `step` / `integer`, empty is `null` never NaN, rules in `core/numberField.ts`                                                                                                                                                                |
| Combobox             | `Combobox`                                                                         | `createCombobox` (`core/uiDomCombobox.ts`)                                                                                                             | typeahead; static `options` or async `loadOptions(query)` with loading / empty / error states; groups, keywords, `allowFreeText`; model in `core/uiComboboxModel.ts`                                                                                                                               |
| Inline state         | `InlineStatus`, `InlineProgress`, `InlineError`, `EmptyState`, `PanelStatus`       | `createInlineStatus`, `createEmptyState` (`core/uiDomFields.ts`)                                                                                       | errors carry Retry; `InlineStatus` tones: saving, saved, error, warning, info, neutral                                                                                                                                                                                                             |
| Dialog               | `Dialog`                                                                           | `DialogSystem.openForm`, `form`, `confirm`                                                                                                             | native `<dialog>`; footer `[Destructive] ... [Cancel][Secondary][Primary]`; field types text / textarea / select / number; `mode: "info"` (single Close, no Cancel); `handle.revalidate()`                                                                                                         |
| Menu                 | `Menu`, `MenuItem`, `MenuButton`                                                   | `core/uiDomOverlays.ts`; context menus `core/uiDomContextMenu.ts`                                                                                      | destructive item last after a separator                                                                                                                                                                                                                                                            |
| Floating             | `Popover`, `HoverCard`, `Tooltip`, `FloatingBar`                                   | `core/uiDomOverlays.ts` (`attachTooltip`)                                                                                                              | `popover` attribute with anchor positioning and a JS fallback                                                                                                                                                                                                                                      |
| Panels               | `SidePanel`, `PanelShell`                                                          | `core/uiDomPanels.ts`                                                                                                                                  | header slots: leading, title, primary, zoom, fit, export, help, overflow, actions                                                                                                                                                                                                                  |
| Toggle controls      | `Checkbox`, `Radio` / `RadioGroup`, `Switch`, `Slider`, `SegmentedControl`, `Tabs` | `createCheckbox`, `createRadio`, `createRadioGroup`, `createSwitch`, `createSlider`, `createSegmentedControl`, `createTabs` in `core/uiDomControls.ts` | `disabledReason`, sizes sm / md, indeterminate checkbox; segmented = immediate one-of-N (radiogroup), tabs = switch a view (tablist); arrow keys move and select                                                                                                                                   |
| Settings             | `SettingRow`, `UnsavedBar`, `ToneStatus`; `AsyncActionButton` (`chrome/settings/`) | none                                                                                                                                                   | `ToneStatus` maps success / info / warning / neutral / error onto `InlineStatus` and `InlineError`                                                                                                                                                                                                 |
| Icon picker          | none                                                                               | `showIconPicker(anchor, options)` (`utils/iconPicker.ts`)                                                                                              | every icon choice; pass a `context` so it remembers its tab and weight                                                                                                                                                                                                                             |

Everything above is shared. Don't build a second look; add a missing control to
the shared set and to the component gallery (`npm run test:visual` shows every
component in Flow light and dark).

### Assembly rules — panels, modelers, controls

- **Open a panel through the host seam.** `src/editor/flowPanel.ts`
  (`openFlowPanel`, `attachFlowPanel`, `flowWebviewOptions`) owns panel
  options, the shared Flow chrome bridge and link routing; `attachFlowPanel`
  calls `registerFlowPanel` from `src/services/flowThemeBroadcaster.ts` so
  theme changes reach the panel. No other file calls `createWebviewPanel`
  (`lint:arch` rule `raw-create-webview-panel`).
- **Build panel HTML through the shell.** `webviewHtml` in
  `src/editor/webviewShell.ts` owns dist-asset URIs, the `<`-escaped
  `window.FLOW_*_INIT` injection, the CSP builder and the nonce. Builders
  supply only per-surface CSP deltas and assets; never write
  `window.FLOW_*_INIT = JSON.stringify(...)` directly (`lint:arch` rule
  `raw-init-injection`).
- **Modelers use the shared seam.** BPMN, DMN and Form panels keep the engine
  adapter in `src/webview/<id>-panel/` and import the generic document sync
  (`src/webview/core/modelerPanelSync.ts`), panel core
  (`src/webview/core/modelerPanel.ts`) and chrome
  (`src/webview/components/ModelerPanel.tsx`). The host side is one descriptor
  in `src/shared/diagramFormats.json` (`modeler: { engine, bundle, initGlobal,
titleLabel, previewCodec, viewType, panelViewType }`) generated into
  `src/shared/diagramRegistry.generated.ts`, consumed by
  `src/editor/modelerPanel.ts` and `src/editor/handlers/modelerHandler.ts`.
  Panel messages are the typed `MODELER_*` family in
  `src/shared/payloads/modelerPayloads.ts` with a `format` discriminator.
- **Live-render embed cards own their DOM.** When the block has no SVG pipeline
  (spreadsheet grid, Form JSON schema), the content renderer mounts the engine
  in the shared card directly and tears it down in `disposePreview`; no
  `flow-preview` comment and no offscreen round trip (`previewCodec: null` on
  the descriptor). Form export falls back to its JSON schema code block;
  spreadsheet exports inline as a table (external files skipped with a note).
- **Zoom and find are shared controls.** Panels use `PanelShell` /
  `createPanelShell` slots with `src/webview/core/panelZoom.ts` and
  `src/webview/core/panelFindBar.ts`, not a private zoom row or popover.
- **Feedback uses the shared state components.** Fatal states carry Retry or a
  concrete next step through `InlineError` / `PanelStatus`; embed cards use
  `src/webview/core/uiDomEmbedCard.ts`; read-only Markdown prose renders with
  `marked()` inside `.md-prose` (raw HTML escaped and sanitised).
- **Drawio stays the documented exception.** Drawio files stay plain image
  nodes edited and exported in the external draw.io app (double-click to open).
  They do not render an embed card, toolbar actions or a save badge; adding one
  would duplicate the external editor's own save/export flow.

### Styling tiers — the decision rule

Webview styling is three tiers (ADR [0004](../../docs/adr/0004-design-system-and-themes.md));
the tier decides the idiom, not taste.

| Tier                     | Use it for                                                                | How                               | Lives in                           |
| ------------------------ | ------------------------------------------------------------------------- | --------------------------------- | ---------------------------------- |
| 1. **Tokens**            | Any design value (colour, spacing, radius, shadow, z-index)               | `var(--token)`, never a raw value | `shared/tokens/`, `shared/themes/` |
| 2. **Component classes** | A reusable pattern, or anything rendered in imperative or ProseMirror DOM | a `ui-*` class from the catalog   | `shared/ui/*.css`                  |
| 3. **Inline utilities**  | One-off layout inside React markup (flex, gap, width)                     | Tailwind utilities in `className` | React markup only                  |

Documented surface idioms:

- **Read-only Markdown** (AI Explain panel, wikilink hover preview): `marked()`
  output inside `.md-prose` (or `.md-prose md-prose-compact`), one definition in
  `core/mdProse.css`. Extend it rather than restyling prose per surface.
- **Settings panel** (`chrome/settings/`): `SettingRow`, `UnsavedBar` and the
  shared fields; utilities only for page layout.
- **Graph panel** (`graph-panel/`): always dark, its own `--graph-*` tokens
  (`themes/graph.css`), colours resolved through `foam/lib/palette.ts`; D3 and
  canvas drawing sit outside the component layer.

### Editor chrome

ADR [0013](../../docs/adr/0013-editor-commands-and-chrome.md): the toolbar (`toolbar/`), contextual
selection bar, block menu and `+` handle (`core/blockMenu.ts`), context menus
(`core/uiDomContextMenu.ts`), find bar (`.ui-find-bar`) and Properties panel
tabs (`registerInspectorTab`) are built from the `EditorCommand` registry and
these components. Add an editor action as a registry entry, not a button
([RECIPES.md](RECIPES.md) § Editor command). The toolbar is icon-only except
Paragraph ▾, + Insert ▾ and Ask AI ▾; items hide one at a time by `hideRank`
into », and ⋯ is the fixed app menu (surface `more`). The right-hand panel is
called Properties in the UI; code keeps the `inspector` names. Toolbar buttons
are 28px `IconButton`s, never disabled for lack of editor focus; a disabled one
says why in its tooltip. The table context menu reads Cut / Copy / Paste, then
the icon strip of insert and delete actions between two separators, then the
Row / Column / Table submenus for the advanced actions (settled; spec 128 §6.1).

### Buttons and danger

- **Footer order:** `[Destructive] ... [Cancel] [Secondary] [Primary]`. One
  primary per state, last on the right, a verb label, never "OK". Cancel is ghost.
  Primary is disabled until required fields are valid, with a hint.
- **Primary action:** the shared primary button (`.ui-button-primary`,
  `Button` / `createButton` `variant: "primary"`) is the one primary look:
  `--btn-primary-bg` solid blue fill, `--btn-primary-fg` white text,
  `--btn-primary-font-weight` semibold, shared `--font-sans` and shared Phosphor
  icon sizing. PPTX Present, Edit source, Apply to note and dialog primary
  actions all use it; don't add a per-surface primary style.
- **Danger style:** destructive actions use red text and a matching red icon on
  the shared danger-subtle surface with a danger border (`.ui-button-danger`,
  `.ui-icon-button-danger` in `shared/ui/button.css`; `.ui-menu-item-danger` in
  `shared/ui/menu.css` also gets the danger tint). Hover strengthens the tint;
  buttons keep the `--color-danger` border. Last in menus, after a separator;
  far left in dialog footers. Never ship a red-text-only delete action: pair the
  danger variant with an icon (the shared trash icon for delete/remove/discard,
  the action's own red icon where it is not a delete).
- **Every destructive action is red, on every surface** (menus, icon strips,
  toolbars, buttons, bars, dialogs): text and icon in `--color-danger`, on the
  shared danger surface. Destructive
  means it deletes, removes, clears, discards or reverts content or data:
  Delete row / column / table / block / selection, Clear cells, Remove link,
  Clear formatting, Clear conversation, Discard, Revert. Set `danger: true` on
  the command in `shared/editorCommandMeta.ts` (menus and strips render it), or
  `variant: "danger"` / `danger` on a button. An action that keeps the content
  ("Turn into paragraph", "Clear filter", "Keep mine") is not destructive. Icon
  inside a danger control must follow its red (`color: inherit`), never stay
  muted. `editorCommandMeta.test.ts` fails when a command whose id or label says
  delete, remove, clear, discard, revert or reject is not `danger`; a command
  that matches but is not destructive goes on its `NOT_DESTRUCTIVE` list with a reason.
- **The only solid red button** is the final confirm of a destructive
  confirmation dialog ("Remove token?"): `.ui-button-danger-solid`, rendered by
  `DialogSystem.form({ destructive: { confirmLabel } })` / `confirm({ destructive: true })`,
  with the shared trash icon.
- Hover and focus come from the component: stronger tint on hover, `outline: var(--focus-ring)` on focus.

### Dialogs

Every modal is `DialogSystem.openForm()` / `form()` / `confirm()`
(`core/dialogSystem.ts`, options in `core/dialogForm.ts`): a native `<dialog>`
with ARIA, focus trap and the shared footer. Recipe: [RECIPES.md](RECIPES.md) § Dialog.
`DialogSystem.open()`, `.button()`, `.field()` and `openPromiseDialog()` are
deprecated with no callers; never use them, and never hand-roll an overlay.

- **Dismissal:** Escape, Cancel, Close or ✕. A backdrop click **does nothing**:
  a stray click would discard input. `lint:arch` warns (`modal-backdrop-no-close`)
  on a webview overlay that closes on a `target === <el>` check.
- **Not dialogs:** the find/replace bar (non-modal floating toolbar), the
  AI Explain side panel, the Properties panel and the BPMN / Drawing /
  Spreadsheet / PDF custom editors. Don't generalise their behaviour to modals.

### Popup menus and dropdowns

Three helpers for three popup shapes; legitimately separate, don't merge them
into one generic dropdown.

| Helper                                         | Use for                                                                                 | Rendering                 |
| ---------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------- |
| `openContextMenu` (`core/uiDomContextMenu.ts`) | Right-click menus built from the `EditorCommand` registry, with separators and submenus | Plain DOM                 |
| `Menu` (`components/Menu.tsx`)                 | Toolbar menus (Export, Paragraph, Table, Ask AI, ⋯) and the » overflow                  | React                     |
| `createCombobox` (`core/uiDomCombobox.ts`)     | Typeahead fields: the link dialog's URL field, the code block toolbar's language select | Plain DOM, floating popup |

### Icons

Chrome uses Phosphor Duotone SVG through one helper: `Icon`
(`components/Icon.tsx`) or `createIcon` (`core/uiDomButtons.ts`), sizes
12/14/16/20, `currentColor`. The map is generated from `@phosphor-icons/core`
into `icons/phosphorIcons.ts` by `npm run generate:phosphor-icons`; edit
`MAP` in `scripts/generate-phosphor-chrome-icons.js`, not the generated file.
Names keep their `codicon-*` class so existing selectors stay valid. Where the
map has no entry, the helper falls back to the codicon font, then the SVG gap
set on the 16px grid (`icons/gapIcons.ts`). Phosphor and Font Awesome are also
used for user content (panel icons, frontmatter, Quick prompts), rendered with
`renderIcon(id)` (`core/iconSets.ts`, ADR 0007). No emoji or Unicode glyphs as
icons. A soft Flow-blue glow is reserved for active/primary Phosphor glyphs.

### Copy

Sentence case for titles, labels, menus and buttons. Verb first and specific.
"..." only when the action opens more input. Errors say what happened, why, and
what to do. A disabled control says why. Product names only from `PRODUCT`;
third parties as Excalidraw, MCP. Shortcuts rendered by one
helper per OS (`commandShortcutLabel`).

## 8. Feedback and interaction

Read this before adding **any** user-facing feedback for an async operation,
error, confirmation or settings control. Each rule names the shared helper that
implements it.

### 8.1 The feedback decision rule

Toasts are **never** step-by-step progress: VS Code stacks them, so a repeated
action leaves cards the user dismisses one at a time.

```mermaid
flowchart TB
    start{"Reporting something<br/>to the user"} --> kind{"What kind?"}

    kind -->|"intermediate step of<br/>a user-triggered action"| sbp["**startLongRunningOperation()**<br/>core/longRunningOperation.ts<br/>(status bar via createStatusBarProgress)<br/>NOT withProgress/Notification"]
    kind -->|"background state<br/>checked on later"| persist["**updateFlowStatus(slice, patch)**<br/>services/flowStatusState.ts<br/>one of the four Flow status items"]
    kind -->|failure| err["**showError(err, prefix?, ...actions)**<br/>features/notifications.ts<br/>add Retry / Open Settings /<br/>Open Output when one applies"]
    kind -->|"terminal success"| act{"Is there a follow-up<br/>worth clicking?"}

    act -->|yes| toast["**showSuccessWithActions(msg, ...actions)**<br/>Open file,<br/>Show in Folder, Reload"]
    act -->|no| check["**flashSuccess(msg)**<br/>core/notifications.ts<br/>green $(check) item for 5s,<br/>click opens the log"]

    kind -->|"needs a yes/no<br/>before proceeding"| conf["**confirmModal(msg, label, {severity})**<br/>features/notifications.ts"]

    classDef pick fill:#e8f4fe,stroke:#155DFF
    class sbp,persist,err,toast,check,conf pick
```

`flashSuccess` is for user-triggered work that finished and succeeded (Link
Guardian fixes, git sync, graph index, skill add). Not for progress, warnings,
failures or neutral results ("No broken links", "Copied"), and not for routine
autosave: those keep `setStatusBarMessage`.

The status items (`flow.status.graph`, `.writing`, `.updates`) are fixed by
ADR 0017 and render in the shared Flow status bar on every document/panel
webview, plus one transient `flashSuccess` item: a new indicator extends a
slice of `flowStatusState` and `features/flowStatusModel.ts`; it never creates
a native status bar item. The same bar carries the Theme picker and the single
sun/moon Light/Dark toggle button on every covered surface ([RECIPES.md](RECIPES.md) § Status indicator). Warning and error use the
item's background tone. A status-only failure with no toast is acceptable
**only** for background work the user didn't trigger (e.g. indexing).

**Exception:** the knowledge-graph rebuild/quick scan (`features/flow/commands.ts`)
deliberately uses `withProgress` / `ProgressLocation.Notification`.

### 8.2 The notification helpers

`src/features/notifications.ts` (host only; implemented in `src/core/notifications.ts`, which services and core import to avoid a layer inversion) wraps `vscode.window.show*Message`
so wording, actions and modality can't drift per call site. **Don't call
`vscode.window.show*Message` directly** for these cases.

| Helper                                              | Replaces                                                               |
| --------------------------------------------------- | ---------------------------------------------------------------------- |
| `showSuccessWithActions(message, ...actions)`       | `showInformationMessage` for a terminal success                        |
| `showWarningWithActions(message, ...actions)`       | `showWarningMessage` (e.g. "Open Settings")                            |
| `showError(error, prefix?, ...actions)`             | `toErrorMessage(err)` + `showErrorMessage`                             |
| `confirmModal(message, confirmLabel, { severity })` | the `showXMessage(msg, { modal: true }, "X")` + `choice === "X"` dance |

About 40 older files still call `vscode.window.show*Message` directly: migrate
when you touch one (`lint:arch` `show-message` fails a new file and keeps them
in a shrink-only baseline). Signatures: [ABSTRACTIONS.md](ABSTRACTIONS.md) § Before you build X, use Y.

**Output channels:** general logging goes through `core/logger.ts` into the
shared "Flow" channel. A dedicated channel exists only for a long-running
operation's streamed subprocess output (ADR 0010), named with
`subChannelName(<sub>)`: "Flow: Plugins", "Flow: Environment setup" (colon, sentence case).

### 8.3 Modal confirmation parity

If an action is reachable from more than one entry point (a command _and_ a
Settings button), **every** entry point shows the same confirmation. On the host
that is one `confirmModal()` call; in the webview one `DialogSystem.confirm()`
call, shared by both paths.

### 8.4 Inline status and loading affordances

| Situation                                                                       | Use                                                                                                                                       |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Lightweight non-blocking status (connection state, path validity, a probe step) | `<InlineStatus tone=…>` / `createInlineStatus` (`components/InlineStatus.tsx`)                                                            |
| An operation failed and the user must act                                       | `<InlineError>` with Retry (`components/InlineError.tsx`)                                                                                 |
| Settings button running an async action                                         | `<AsyncActionButton idleLabel busyLabel busy>` (`chrome/settings/AsyncActionButton.tsx`): disables and swaps to "Installing…", no spinner |
| Inline editor or content-area async action (AI refine)                          | `<Spinner>` / `createSpinner()`, with or without text                                                                                     |

`InlineStatus` owns the tone's colour token and codicon; don't hand-write a
coloured `<span>`. The convention follows the surface: don't mix the two loading
styles on one surface. Advanced settings hide behind a collapsed
`<details><summary>Advanced: …</summary></details>`;
don't invent a separate page or feature flag.

### 8.5 Secret key naming

Credentials are never stored in settings or files; use VS Code
`SecretStorage`. New keys use dot-separated names (`feature.tokenName`).

### 8.6 Explicit non-goals — don't invent these silently

- **The Flow theme does not follow VS Code.** No `auto` theme, no light/dark
  sync with VS Code; don't raise it in reviews (settled, §1). Evening's light
  content scope is limited to the Markdown paper and the drawing widget by
  decision (ADR 0036); promoting another panel is a deliberate change.
- **No webview-internal toast or snackbar.** Transient success goes to the host
  status bar.
- **No retry/backoff convention.** `updateChecker.ts` and `autoInstaller.ts`
  are one-shot try/catch; needing retries is a decision to raise.
- **No in-editor chat or agent.** The host's agent is the AI surface
  (`AGENTS.md`, "Host agent first").
- **The three popup helpers stay separate** (§7).

If no rule fits what you're building, **ask** before inventing a pattern.

## 9. Enforced rules

`npm run lint:css` (`harness/checks/lint-design-tokens.js`) fails `lint:all` and the
pre-commit hook on these. Remaining literals are frozen per file in the
shrink-only `harness/checks/baselines/design-tokens-baseline.json`: a new one fails, and so does
a stale (too high) entry. Spacing is covered too: a px length in `margin`,
`padding` or `gap` is a `literal-spacing` violation; use `var(--space-*)` or
`var(--flow-space-*)`.

| Rule                      | Do                                                                                             | Don't                                                                                                                                                    |
| ------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Token-only values         | `color: var(--color-fg)`                                                                       | `color: #37352F` (colour, shadow, radius, font size)                                                                                                     |
| No hex fallbacks          | `var(--color-danger)`                                                                          | `var(--color-danger, #de350b)`                                                                                                                           |
| Tokenized z-index         | `var(--z-menu)`                                                                                | `z-index: 1000` (`z-index`: raw ≥ 100); `z-index: 5` (`literal-z-index`: raw other than -1, 0, 1, `auto`)                                                |
| Defined tokens only       | a `var()` that a token file defines                                                            | an undefined or retired token (`retired-token`)                                                                                                          |
| New tokens first          | define it in a `tokens/` or `themes/` file, then reference it                                  | add hex to a component file                                                                                                                              |
| Flat-hyphenated classes   | `.ui-dialog-body`                                                                              | `.dialog__body`, `.btn--primary` (`bem`)                                                                                                                 |
| Theme-safe aliases        | alias a `var(--token)` on `:root,\nbody { … }`                                                 | alias a `var(--token)` on a bare `:root { … }`                                                                                                           |
| No VS Code chrome tokens  | Flow tokens                                                                                    | `--vscode-button-*`, `--vscode-charts-*` outside `graph-panel/` (`vscode-chrome-var`). Other `--vscode-*` in webview components: review-only, not linted |
| Cascade layers (ADR 0004) | every rule inside one layer of `shared/layers.css`; every bundle that emits CSS imports the layer order first (CSS-free lazy entries need a listed reason in `harness/checks/baselines/layer-entry-exempt.json`) | a rule outside a layer (`unlayered`)                                                                                                                     |
| One home per class        | a class's base rule in one file                                                                | the same base rule in several files (`duplicate-class`)                                                                                                  |
| Size and motion           | files under 500 lines; list the animated properties                                            | `transition: all`; `!important` without a `/* !important: reason */` comment                                                                             |

Layer order: `properties, theme, base, vendor, tokens, content, components,
utilities, ui, widgets, features, overrides`. Third-party widget CSS (pdf.js,
bpmn-js, Excalidraw, IronCalc) sits in `widgets`; codicons and
prosemirror-tables in `vendor`.

**Why the theme-safe alias rule matters:** a custom property whose value is
`var(--x)`, declared only on a lone `:root {}`, resolves against `<html>`'s theme
forever, but `[data-theme]` is sometimes on `<body>` only (`applyFlowTheme()`
sets both). The alias sticks on the light value and gives a white page with dark
cards. A literal value on a bare `:root` is fine.

Review rules (not linted):

- Exactly one primary button per dialog or view.
- Reuse a catalogued component (§7) before writing styling; add a reusable
  pattern to `shared/ui/` and the gallery.
- Inline utilities for one-off layout only, never to rebuild a tier-2 component.
- Spacing only from the `--space-*` scale (§4).

**Sources:** tokens `src/webview/shared/tokens/` and `themes/` · layer order
`src/webview/shared/layers.css` · component classes `src/webview/shared/ui/*.css` ·
read-only prose `src/webview/core/mdProse.css` · values
[DESIGN-TOKENS.md](DESIGN-TOKENS.md).
