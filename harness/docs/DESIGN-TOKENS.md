# Design tokens — Flow

> **Generated reference; never edit by hand and never pre-load.** Look up a
> token here when you need its value. Which token to use, and why, is in
> [DESIGN.md](DESIGN.md) (§ 2 Colors to § 6 Shapes, § 9 Enforced rules).

<!-- BEGIN GENERATED: design-tokens (npm run generate:design-tokens; do not edit by hand) -->

## Token reference (generated)

Generated from the token files by `npm run generate:design-tokens`; `npm run lint:all` fails when it is stale. Change a token in its file, then regenerate. Retired legacy aliases (`--surface-*`, `--text-*`, `--border-*`, `--accent-blue|red|green|yellow`, the `--state-*` colour states, `--ui-font-*`, `--ui-gap*`, `--ui-shadow-*`) fail `lint:css` (rule `retired-token`; the list is `RETIRED_TOKENS` in `harness/checks/lint-design-tokens.js`).

### Cascade layers

Declared once in `src/webview/shared/layers.css`, lowest priority first. Every source stylesheet puts its rules in one of these layers (`lint:css` rule `unlayered`), so a later layer wins whatever the selector specificity.

| # | Layer | Holds |
|---|---|---|
| 1 | `properties` | Tailwind: @property fallbacks for its utilities |
| 2 | `theme` | Tailwind: the theme variables a stylesheet uses |
| 3 | `base` | Tailwind preflight plus element defaults (body, html, panel resets) |
| 4 | `vendor` | third-party CSS that Flow content and components restyle (codicons, prosemirror-tables), imported with layer(vendor) |
| 5 | `tokens` | design tokens and themes (shared/tokens, shared/themes) |
| 6 | `content` | the editor document: prose, code, alerts, tables, links, images, Mermaid |
| 7 | `components` | Tailwind's component layer (unused) |
| 8 | `utilities` | Tailwind utility classes |
| 9 | `ui` | shared Flow components (shared/ui, mdProse, dialogSystem, iconSets) |
| 10 | `widgets` | third-party widgets that style their own DOM (pdf.js, bpmn-js, Excalidraw, IronCalc), imported with layer(widgets): above ui so generic Flow classes (.overlay, .dialog) never restyle a widget's internals, below features so panel CSS can override them |
| 11 | `features` | feature chrome, embedded block cards, panels |
| 12 | `overrides` | state-wide overrides that must beat every feature (presentation mode) |

### Primitives

Raw palette ramps. Components never use these; the themes map them onto `--color-*`.

Source: `src/webview/shared/tokens/primitives.css`.

| Ramp | Steps |
|---|---|
| `--neutral-*` | 0 `#FFFFFF` · 50 `#FAFAF9` · 100 `#F7F6F3` · 150 `#EFEFED` · 200 `#EBEBEA` · 250 `#E9E9E7` · 300 `#C9C8C6` · 350 `#C7C6C3` · 400 `#B5B4B1` · 500 `#9B9A97` · 550 `#808080` · 600 `#787774` · 650 `#6B6A67` · 700 `#5F5E5A` · 800 `#37352F` · 900 `#1A1917` |
| `--night-*` | 950 `#121110` · 900 `#1C1B18` · 850 `#1F1E1B` · 800 `#252320` · 750 `#2D2B27` · 700 `#34322D` · 600 `#4A4740` · 550 `#524E49` · 500 `#6B6660` · 400 `#8A847B` · 350 `#A29C92` · 300 `#B8B1A6` · 200 `#E6E1D8` |
| `--blue-*` | 100 `#DBEAFE` · 300 `#78A4FF` · 200 `#99BAFF` · 600 `#155DFF` · 650 `#0F56F5` · 700 `#0042E0` |
| `--green-*` | 100 `#D1FAE5` · 300 `#81C995` · 600 `#1A7F37` · 700 `#146C2E` |
| `--yellow-*` | 100 `#FEF3C7` · 300 `#FBBF24` · 600 `#D97706` · 700 `#92400E` |
| `--orange-*` | 300 `#FFCA28` · 600 `#D16B0A` |
| `--red-*` | 100 `#FEE2E2` · 300 `#F28B82` · 600 `#D32F2F` · 700 `#B91C1C` |
| `--purple-*` | 100 `#EDE9FE` · 300 `#CE9BFF` · 600 `#7B41C1` |

### Semantic colours (Flow light / Flow dark)

Use these in components. Light is the default (`:root, [data-theme="light"]`), dark is `[data-theme="dark"]`.

Sources: `src/webview/shared/themes/flow-light.css`, `src/webview/shared/themes/flow-dark.css`.

| Token | Light | Dark | Group |
|---|---|---|---|
| `--color-bg` | `var(--neutral-0)` | `var(--night-850)` | Semantic: surfaces |
| `--color-bg-sidebar` | `var(--neutral-50)` | `var(--night-900)` |  |
| `--color-bg-raised` | `var(--neutral-0)` | `var(--night-800)` |  |
| `--color-bg-elevated` | `var(--neutral-0)` | `var(--night-750)` |  |
| `--color-bg-input` | `var(--neutral-0)` | `var(--night-750)` |  |
| `--color-bg-button` | `var(--neutral-150)` | `var(--night-750)` |  |
| `--color-bg-controls` | `var(--neutral-200)` | `var(--night-750)` |  |
| `--color-bg-subtle` | `rgba(128, 128, 128, 0.06)` | (same) |  |
| `--color-bg-scrim` | `rgba(0, 0, 0, 0.45)` | `rgba(0, 0, 0, 0.60)` |  |
| `--color-fg` | `var(--neutral-800)` | `var(--night-200)` | Semantic: text |
| `--color-fg-muted` | `var(--neutral-700)` | `var(--night-300)` |  |
| `--color-fg-subtle` | `var(--neutral-650)` | `var(--night-350)` |  |
| `--color-fg-placeholder` | `var(--neutral-650)` | `var(--night-350)` |  |
| `--color-fg-disabled` | `var(--neutral-350)` | `var(--night-550)` |  |
| `--color-fg-inverse` | `var(--neutral-0)` | `var(--night-850)` |  |
| `--color-fg-link` | `var(--blue-650)` | `var(--blue-300)` |  |
| `--color-fg-on-accent` | `var(--neutral-0)` | (same) |  |
| `--color-fg-on-danger` | `var(--neutral-0)` | `var(--neutral-0)` |  |
| `--color-border` | `var(--neutral-250)` | `var(--night-700)` | Semantic: borders and focus |
| `--color-border-strong` | `var(--neutral-300)` | `var(--night-600)` |  |
| `--color-border-subtle` | `rgba(128, 128, 128, 0.12)` | (same) |  |
| `--color-border-danger` | `var(--red-600)` | `var(--red-300)` |  |
| `--color-focus` | `var(--blue-600)` | `var(--blue-300)` |  |
| `--color-accent` | `var(--blue-600)` | `var(--blue-300)` | Semantic: accent and status |
| `--color-accent-solid` | `var(--blue-600)` | `var(--blue-600)` |  |
| `--color-accent-solid-hover` | `var(--blue-700)` | `#1F64FD` |  |
| `--color-accent-text` | `var(--blue-650)` | `var(--blue-300)` |  |
| `--color-accent-hover` | `var(--blue-700)` | `var(--blue-200)` |  |
| `--color-accent-text-hover` | `var(--blue-700)` | `var(--blue-200)` |  |
| `--color-accent-subtle` | `rgba(21, 93, 255, 0.08)` | `rgba(120, 164, 255, 0.12)` |  |
| `--color-danger` | `var(--red-700)` | `var(--red-300)` |  |
| `--color-danger-solid` | `var(--red-700)` | `var(--red-600)` |  |
| `--color-danger-subtle` | `rgba(211, 47, 47, 0.08)` | `rgba(242, 139, 130, 0.12)` |  |
| `--color-success` | `var(--green-700)` | `var(--green-300)` |  |
| `--color-warning` | `var(--yellow-700)` | `var(--yellow-300)` |  |
| `--color-agent` | `var(--purple-600)` | `var(--purple-300)` | The host agent as an author (spec 142 review bar and conflicts). |
| `--color-hover` | `var(--neutral-200)` | `var(--night-750)` | Semantic: interactive states |
| `--color-selected` | `#E8F4FE` | `#1E344C` |  |
| `--color-active` | `rgba(21, 93, 255, 0.12)` | `rgba(120, 164, 255, 0.16)` |  |
| `--color-pressed` | `rgba(0, 0, 0, 0.08)` | `rgba(255, 255, 255, 0.06)` |  |
| `--color-drag-over` | `rgba(21, 93, 255, 0.06)` | `rgba(120, 164, 255, 0.08)` |  |
| `--color-switch-track-off` | `var(--neutral-550)` | `var(--neutral-550)` |  |
| `--state-disabled-opacity` | `0.4` | (same) |  |
| `--shadow-color` | `rgba(0, 0, 0, 0.12)` | `rgba(0, 0, 0, 0.45)` |  |
| `--accent-red-rgb` | `211, 47, 47` | `242, 139, 130` | Accent colors without a semantic role |
| `--accent-orange` | `var(--orange-600)` | `var(--orange-300)` |  |
| `--accent-purple` | `var(--purple-600)` | `var(--purple-300)` |  |
| `--accent-green-light` | `var(--green-100)` | `color-mix(in srgb, var(--green-300) 16%, var(--color-bg))` | Pastel status-badge backgrounds |
| `--accent-blue-light` | `var(--blue-100)` | `color-mix(in srgb, var(--blue-300) 16%, var(--color-bg))` |  |
| `--accent-yellow-light` | `var(--yellow-100)` | `color-mix(in srgb, var(--yellow-300) 16%, var(--color-bg))` |  |
| `--accent-red-light` | `var(--red-100)` | `color-mix(in srgb, var(--red-300) 16%, var(--color-bg))` |  |
| `--accent-purple-light` | `var(--purple-100)` | `color-mix(in srgb, var(--purple-300) 16%, var(--color-bg))` |  |
| `--editor-bg` | `var(--neutral-0)` | `var(--night-850)` | Editor surface |
| `--editor-fg` | `var(--neutral-900)` | `var(--night-200)` |  |
| `--presentation-backdrop` | `#2B2A28` | `var(--night-950)` |  |
| `--image-overlay-scrim` | `rgba(0, 0, 0, 0.6)` | `rgba(0, 0, 0, 0.6)` | Image hover metadata overlay: same in both themes (white text on a dark scrim). |
| `--image-overlay-fg` | `var(--neutral-0)` | `var(--neutral-0)` |  |
| `--editor-selection-bg` | `rgba(21, 93, 255, 0.12)` | `rgba(120, 164, 255, 0.18)` |  |
| `--editor-cursor` | `var(--neutral-800)` | `var(--night-200)` |  |
| `--editor-gutter-bg` | `var(--neutral-100)` | `#1E1E1E` |  |
| `--editor-gutter-fg` | `var(--neutral-500)` | `var(--night-500)` |  |
| `--editor-code-block-background` | `var(--neutral-100)` | `#1E1E1E` |  |
| `--editor-code-block-text` | `var(--neutral-800)` | `var(--night-200)` |  |
| `--syntax-monospace` | `#C0392B` | `var(--red-300)` | Syntax (inline code / monospace) |
| `--syntax-monospace-bg` | `rgba(192, 57, 43, 0.08)` | `rgba(242, 139, 130, 0.12)` |  |
| `--syntax-heading` | `var(--neutral-800)` | `var(--night-200)` |  |
| `--syntax-link` | `var(--blue-650)` | `var(--blue-300)` |  |
| `--syntax-strong` | `var(--neutral-800)` | `var(--night-200)` |  |
| `--syntax-emphasis` | `var(--neutral-800)` | `var(--night-200)` |  |
| `--syntax-blockquote` | `var(--neutral-600)` | `var(--night-400)` |  |
| `--syntax-comment` | `#6A9955` | `#7C9D6E` |  |
| `--hljs-color-default` | `var(--neutral-800)` | `var(--night-200)` | HLJS syntax colors |
| `--hljs-color-keyword` | `#D73A49` | `#C792EA` |  |
| `--hljs-color-title` | `#6F42C1` | `#82AAFF` |  |
| `--hljs-color-literal` | `#005CC5` | `#89DDFF` |  |
| `--hljs-color-string` | `#22863A` | `#C3E88D` |  |
| `--hljs-color-symbol` | `#E36209` | `#FFCB6B` |  |
| `--hljs-color-comment` | `var(--neutral-600)` | `#676E95` |  |
| `--hljs-color-tag` | `#22863A` | `#F07178` |  |
| `--hljs-color-subst` | `var(--neutral-800)` | `var(--night-200)` |  |
| `--hljs-color-bullet` | `#E36209` | `#FFCB6B` |  |
| `--hljs-color-addition-fg` | `#22863A` | `#C3E88D` |  |
| `--hljs-color-addition-bg` | `rgba(34, 134, 58, 0.15)` | `rgba(195, 232, 141, 0.15)` |  |
| `--hljs-color-deletion-fg` | `#D73A49` | `#F07178` |  |
| `--hljs-color-deletion-bg` | `rgba(215, 58, 73, 0.15)` | `rgba(240, 113, 120, 0.15)` |  |
| `--alert-note` | `#0969DA` | `#58A6FF` | GitHub alert colors (tint: 8% of the hue) |
| `--alert-tip` | `#1A7F37` | `#3FB950` |  |
| `--alert-important` | `#8250DF` | `#A371F7` |  |
| `--alert-warning` | `#9A6700` | `#D29922` |  |
| `--alert-caution` | `#CF222E` | `#F85149` |  |
| `--alert-tint` | `8%` | `14%` |  |
| `--alert-note-bg` | `color-mix(in srgb, var(--alert-note) var(--alert-tint), transparent)` | `color-mix(in srgb, var(--alert-note) var(--alert-tint), transparent)` |  |
| `--alert-tip-bg` | `color-mix(in srgb, var(--alert-tip) var(--alert-tint), transparent)` | `color-mix(in srgb, var(--alert-tip) var(--alert-tint), transparent)` |  |
| `--alert-important-bg` | `color-mix(in srgb, var(--alert-important) var(--alert-tint), transparent)` | `color-mix(in srgb, var(--alert-important) var(--alert-tint), transparent)` |  |
| `--alert-warning-bg` | `color-mix(in srgb, var(--alert-warning) var(--alert-tint), transparent)` | `color-mix(in srgb, var(--alert-warning) var(--alert-tint), transparent)` |  |
| `--alert-caution-bg` | `color-mix(in srgb, var(--alert-caution) var(--alert-tint), transparent)` | `color-mix(in srgb, var(--alert-caution) var(--alert-tint), transparent)` |  |
| `--content-highlight-bg` | `color-mix(in srgb, var(--yellow-300) 35%, transparent)` | `color-mix(in srgb, var(--yellow-300) 28%, transparent)` | <mark> highlight: warm yellow at 35%. |
| `--chip-tint` | `10%` | `18%` | Inline chips (hashtag): hue tint behind text in the hue. |
| `--hashtag-bg` | `color-mix(in srgb, var(--accent-purple) var(--chip-tint), transparent)` | `color-mix(in srgb, var(--accent-purple) var(--chip-tint), transparent)` |  |
| `--hashtag-bg-hover` | `color-mix(in srgb, var(--accent-purple) calc(var(--chip-tint) * 2), transparent)` | `color-mix(in srgb, var(--accent-purple) calc(var(--chip-tint) * 2), transparent)` |  |
| `--text-color-gray` | `#6F6E69` | `#A8A7A3` |  |
| `--text-color-brown` | `#8B5E3C` | `#C9A07E` |  |
| `--text-color-orange` | `#C2410C` | `#FB923C` |  |
| `--text-color-yellow` | `#A16207` | `#FACC15` |  |
| `--text-color-green` | `#15803D` | `#4ADE80` |  |
| `--text-color-blue` | `#1D4ED8` | `#60A5FA` |  |
| `--text-color-purple` | `#7E22CE` | `#C084FC` |  |
| `--text-color-pink` | `#BE185D` | `#F472B6` |  |
| `--text-color-red` | `#B91C1C` | `#F87171` |  |
| `--search-result-bg` | `color-mix(in srgb, var(--yellow-300) 35%, transparent)` | `color-mix(in srgb, var(--yellow-300) 30%, transparent)` | Find: matches yellow 35%, current match orange 45% plus a 1px ring. |
| `--search-result-current-bg` | `color-mix(in srgb, var(--orange-600) 45%, transparent)` | `color-mix(in srgb, var(--orange-300) 45%, transparent)` |  |
| `--search-result-current-shadow` | `var(--orange-600)` | `var(--orange-300)` |  |
| `--md-mermaid-edit-bg` | `var(--neutral-100)` | `#1E1E1E` |  |
| `--panel-col-1` | `color-mix(in srgb, var(--blue-600) 16%, var(--color-bg))` | `color-mix(in srgb, var(--blue-300) 22%, var(--color-bg))` |  |
| `--panel-col-2` | `color-mix(in srgb, var(--yellow-300) 30%, var(--color-bg))` | `color-mix(in srgb, var(--yellow-300) 20%, var(--color-bg))` |  |
| `--panel-col-3` | `color-mix(in srgb, var(--neutral-500) 12%, var(--color-bg))` | `color-mix(in srgb, var(--night-400) 14%, var(--color-bg))` |  |
| `--panel-col-4` | `color-mix(in srgb, #0D9488 16%, var(--color-bg))` | `color-mix(in srgb, #2DD4BF 18%, var(--color-bg))` |  |
| `--panel-col-5` | `color-mix(in srgb, var(--purple-600) 14%, var(--color-bg))` | `color-mix(in srgb, var(--purple-300) 20%, var(--color-bg))` |  |
| `--panel-row-mix` | `15%` | `8%` |  |
| `--panel-row-mix-max` | `72%` | `40%` |  |
| `--ui-glow` | `rgba(21, 93, 255, 0.35)` | `rgba(120, 164, 255, 0.45)` | Glow (image hover / focus) |
| `--ui-glow-dim` | `rgba(21, 93, 255, 0.18)` | `rgba(120, 164, 255, 0.22)` |  |
| `--md-error-bg` | `rgba(211, 48, 48, 0.10)` | `rgba(244, 67, 54, 0.18)` |  |

### Scales

Type, space, control heights, icon sizes, radii, motion, elevation and the z-index ladder.

Source: `src/webview/shared/tokens/scales.css`.

| Token | Value | Theme | Note |
|---|---|---|---|
| `--font-stack-sans` | `'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, Roboto, 'Helvetica Neue', Arial, sans-serif` |  |  |
| `--font-stack-mono` | `'IBM Plex Mono', ui-monospace, 'SF Mono', Menlo, Consolas, 'Cascadia Mono', 'DejaVu Sans Mono', monospace` |  |  |
| `--font-serif` | `'Charter', 'Georgia', 'Cambria', 'Times New Roman', serif` |  |  |
| `--font-size-xs` | `11px` |  | UI type: 11 caption, 12 label/menu, 13 body/button/input, 14 dialog title, 16 page title |
| `--font-size-sm` | `12px` |  |  |
| `--font-size-base` | `13px` |  |  |
| `--font-size-md` | `14px` |  |  |
| `--font-size-lg` | `16px` |  |  |
| `--weight-regular` | `400` |  |  |
| `--weight-medium` | `500` |  |  |
| `--weight-semibold` | `600` |  |  |
| `--content-font-size` | `16px` |  |  |
| `--font-size-3xs` | `9px` |  | version footer |
| `--font-size-2xs` | `10px` |  | compact 16px-high badges |
| `--font-size-title` | `15px` |  | DialogSystem dialog titles and file-row glyphs |
| `--lh-compact` | `1.25` |  | toolbars, labels, table cells |
| `--lh-base` | `1.4` |  | buttons, captions |
| `--lh-body` | `1.5` |  | dialog body text, form fields, list items |
| `--lh-prose` | `1.6` |  | editor prose, reading passages |
| `--space-0` | `0` |  | Space |
| `--space-2` | `2px` |  |  |
| `--space-4` | `4px` |  |  |
| `--space-6` | `6px` |  |  |
| `--space-8` | `8px` |  |  |
| `--space-12` | `12px` |  |  |
| `--space-16` | `16px` |  |  |
| `--space-20` | `20px` |  |  |
| `--space-24` | `24px` |  |  |
| `--space-28` | `28px` |  |  |
| `--space-32` | `32px` |  |  |
| `--flow-space-1` | `4px` |  | list item <-> list item; heading -> its first line |
| `--flow-space-2` | `8px` |  | nested list; inside a card |
| `--flow-space-3` | `12px` |  | paragraph <-> paragraph; list <-> paragraph |
| `--flow-space-4` | `16px` |  | before/after card, table, image, alert, panel, code block |
| `--flow-space-6` | `24px` |  | before/after a horizontal rule |
| `--icon-size-xs` | `12px` |  | Icon sizes: 12 dense, 14 small, 16 default, 20 large |
| `--icon-size-sm` | `14px` |  |  |
| `--icon-size-md` | `16px` |  |  |
| `--icon-size-lg` | `20px` |  |  |
| `--control-h-sm` | `24px` |  | Control heights: compact, default, large |
| `--control-h-md` | `28px` |  |  |
| `--control-h-lg` | `32px` |  |  |
| `--r-sm` | `4px` |  | Radii: 4 controls/chips, 6 menus/cards/tooltips, 8 dialogs/popovers/floating bars |
| `--r-md` | `6px` |  |  |
| `--r-lg` | `8px` |  |  |
| `--r-full` | `9999px` |  |  |
| `--ui-radius-xs` | `2px` |  | Legacy radii with no scale equivalent |
| `--ui-radius-lg` | `10px` |  |  |
| `--ui-radius-xl` | `16px` |  |  |
| `--ui-radius-hairline` | `1px` |  | segments inside a clipped bar |
| `--ui-radius-badge` | `3px` |  | compact 16px-high badges |
| `--dur-fast` | `100ms` |  | hover |
| `--dur-base` | `150ms` |  | menus, toggles |
| `--dur-slow` | `250ms` |  | panels, dialogs |
| `--ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` |  | Motion |
| `--ease-in` | `cubic-bezier(0.4, 0, 1, 1)` |  |  |
| `--ease-out` | `cubic-bezier(0, 0, 0.2, 1)` |  |  |
| `--duration-normal` | `0.2s` |  |  |
| `--duration-slow` | `0.3s` |  |  |
| `--opacity-faint` | `0.3` |  | Opacity |
| `--opacity-muted` | `0.4` |  |  |
| `--opacity-subtle` | `0.6` |  |  |
| `--opacity-default` | `0.82` |  |  |
| `--table-cell-padding` | `6px 10px` |  | Editor prose density |
| `--table-line-height` | `1.45` |  |  |
| `--z-sticky` | `100` |  | fixed chrome: toolbar |
| `--z-editor-overlay` | `150` |  | overlays within the editor surface |
| `--z-menu` | `1000` |  | dropdowns, context menus |
| `--z-popover` | `1001` |  | floating panels: AI explain, search-replace |
| `--z-command` | `1002` |  | slash command menu, context sub-menus |
| `--z-dialog` | `1050` |  | Editor prose density |
| `--z-dialog-elevated` | `1100` |  |  |
| `--z-dialog-top` | `1200` |  | ref popover, color picker |
| `--z-floating` | `1300` |  | floating bubble/formatting bar |
| `--z-modal` | `2000` |  | full-screen modal overlays |
| `--z-tooltip` | `10000` |  | Editor prose density |
| `--z-system` | `10100` |  | link popover, tldraw: above all else |
| `--font-sans` | `var(--font-stack-sans)` |  | The names components use; the literal stacks are --font-stack-* above. |
| `--font-mono` | `var(--font-stack-mono)` |  |  |
| `--font-heading` | `var(--font-sans)` |  |  |
| `--font-code` | `var(--font-mono)` |  |  |
| `--focus-ring` | `2px solid var(--color-focus)` |  |  |
| `--elev-0` | `none` |  | Elevation: e0 border only, e1 menus/tooltips, e2 floating bars/panels, e3 dialogs |
| `--elev-1` | `0 2px 8px var(--shadow-color)` |  |  |
| `--elev-2` | `0 4px 16px var(--shadow-color)` |  |  |
| `--elev-3` | `0 18px 48px var(--shadow-color)` |  |  |

### Theme-independent constants

Values that do not change with the theme.

Source: `src/webview/shared/tokens/semantic.css`.

| Token | Value | Note |
|---|---|---|
| `--pdf-highlight-yellow` | `#FFFF98` |  |
| `--pdf-highlight-green` | `#53FFBC` |  |
| `--pdf-highlight-blue` | `#80EBFF` |  |
| `--pdf-highlight-pink` | `#FFCBE6` |  |
| `--pdf-highlight-red` | `#FF4F5F` |  |
| `--bpmn-color-blue-fill` | `#DBEAFE` |  |
| `--bpmn-color-blue-stroke` | `#1D4ED8` |  |
| `--bpmn-color-green-fill` | `#DCFCE7` |  |
| `--bpmn-color-green-stroke` | `#15803D` |  |
| `--bpmn-color-amber-fill` | `#FEF3C7` |  |
| `--bpmn-color-amber-stroke` | `#B45309` |  |
| `--bpmn-color-red-fill` | `#FEE2E2` |  |
| `--bpmn-color-red-stroke` | `#B91C1C` |  |
| `--bpmn-color-violet-fill` | `#EDE9FE` |  |
| `--bpmn-color-violet-stroke` | `#6D28D9` |  |
| `--bpmn-color-slate-fill` | `#F1F5F9` |  |
| `--bpmn-color-slate-stroke` | `#475569` |  |
| `--modal-scrim` | `rgba(0, 0, 0, 0.5)` | Full-screen modal scrim (DialogSystem, Settings overlay); constant, unlike the themed --color-bg-scrim. |
| `--presentation-page-shadow` | `0 12px 48px rgba(0, 0, 0, 0.45)` | Presentation: the page lifts off the dark stage in both themes. |
| `--shadow-color-soft` | `rgba(0, 0, 0, 0.08)` | Soft second layer under a large elevation (emoji picker). |
| `--segment-selected-shadow` | `0 2px 4px rgba(0, 0, 0, 0.1)` | Segmented mode toggle (link dialog): selected lift and hover wash. |
| `--segment-hover-bg` | `rgba(255, 255, 255, 0.05)` |  |
| `--drawing-scroll-indicator-tint` | `rgba(99, 102, 241, 0.22)` | Drawing panel scroll-edge indicators (indigo). |
| `--drawing-scroll-indicator-edge` | `rgba(99, 102, 241, 0.5)` |  |
| `--cat-orange-bg` | `#FFEDD5` | Category pills (utils/categoryStyles.ts): pastel bg, dark ink; Red, Yellow, Green, Blue, Purple use accent tokens. |
| `--cat-orange-fg` | `#C2410C` |  |
| `--cat-amber-bg` | `#FEF3C7` |  |
| `--cat-amber-fg` | `#B45309` |  |
| `--cat-lime-bg` | `#ECFCCB` |  |
| `--cat-lime-fg` | `#3F6212` |  |
| `--cat-teal-bg` | `#CCFBF1` |  |
| `--cat-teal-fg` | `#0F766E` |  |
| `--cat-cyan-bg` | `#CFFAFE` |  |
| `--cat-cyan-fg` | `#0E7490` |  |
| `--cat-sky-bg` | `#E0F2FE` |  |
| `--cat-sky-fg` | `#0369A1` |  |
| `--cat-indigo-bg` | `#E0E7FF` |  |
| `--cat-indigo-fg` | `#4338CA` |  |
| `--cat-pink-bg` | `#FCE7F3` |  |
| `--cat-pink-fg` | `#9D174D` |  |
| `--cat-rose-bg` | `#FFE4E6` |  |
| `--cat-rose-fg` | `#BE123C` |  |
| `--cat-slate-bg` | `#F1F5F9` |  |
| `--cat-slate-fg` | `#475569` |  |
| `--cat-gray-bg` | `#F3F4F6` |  |
| `--cat-gray-fg` | `#374151` |  |

### Component tokens

Starting values for the shared components (`shared/ui/`). They reference semantic tokens and scales only.

Source: `src/webview/shared/tokens/components.css`.

| Token | Value | Note |
|---|---|---|
| `--btn-height` | `var(--control-h-md)` | Buttons |
| `--btn-padding-x` | `var(--space-12)` |  |
| `--btn-gap` | `var(--space-6)` |  |
| `--btn-radius` | `var(--r-sm)` |  |
| `--btn-font-size` | `var(--font-size-base)` |  |
| `--btn-font-weight` | `var(--weight-medium)` |  |
| `--btn-bg` | `var(--color-bg-button)` |  |
| `--btn-bg-hover` | `var(--color-hover)` |  |
| `--btn-fg` | `var(--color-fg)` |  |
| `--btn-border` | `var(--color-border)` |  |
| `--btn-primary-bg` | `var(--color-accent-solid)` |  |
| `--btn-primary-bg-hover` | `var(--color-accent-solid-hover)` |  |
| `--btn-primary-fg` | `var(--color-fg-on-accent)` |  |
| `--btn-primary-font-weight` | `var(--weight-semibold)` |  |
| `--btn-danger-bg` | `var(--color-danger-solid)` |  |
| `--btn-danger-fg` | `var(--color-fg-on-danger)` |  |
| `--btn-danger-soft-bg` | `var(--color-danger-subtle)` |  |
| `--btn-danger-soft-bg-hover` | `color-mix(in srgb, var(--color-danger) 18%, transparent)` |  |
| `--btn-danger-border` | `var(--color-border-danger)` |  |
| `--btn-danger-font-weight` | `var(--weight-medium)` |  |
| `--btn-transition` | `background-color var(--dur-fast) var(--ease-standard)` |  |
| `--control-height` | `var(--control-h-md)` | Form controls (inputs, selects, toggles) |
| `--control-padding-x` | `var(--space-8)` |  |
| `--control-radius` | `var(--r-sm)` |  |
| `--control-font-size` | `var(--font-size-base)` |  |
| `--control-bg` | `var(--color-bg-input)` |  |
| `--control-fg` | `var(--color-fg)` |  |
| `--control-border` | `var(--color-border-strong)` |  |
| `--control-border-focus` | `var(--color-focus)` |  |
| `--control-placeholder` | `var(--color-fg-placeholder)` |  |
| `--toolbar-block-w` | `calc(var(--space-24) * 5 - var(--space-2))` | Toolbar: Paragraph ▾ has one width for every block name (spec 124 FR-004) |
| `--menu-bg` | `var(--color-bg-raised)` | Menus and dropdowns |
| `--menu-fg` | `var(--color-fg)` |  |
| `--menu-border` | `var(--color-border)` |  |
| `--menu-radius` | `var(--r-md)` |  |
| `--menu-shadow` | `var(--elev-1)` |  |
| `--menu-padding` | `var(--space-4)` |  |
| `--menu-item-height` | `var(--control-h-md)` |  |
| `--menu-item-padding-x` | `var(--space-8)` |  |
| `--menu-item-radius` | `var(--r-sm)` |  |
| `--menu-item-hover` | `var(--color-hover)` |  |
| `--menu-font-size` | `var(--font-size-sm)` |  |
| `--menu-z` | `var(--z-menu)` |  |
| `--popover-bg` | `var(--color-bg-raised)` | Popovers and floating bars |
| `--popover-border` | `var(--color-border)` |  |
| `--popover-radius` | `var(--r-lg)` |  |
| `--popover-shadow` | `var(--elev-2)` |  |
| `--popover-padding` | `var(--space-12)` |  |
| `--popover-z` | `var(--z-popover)` |  |
| `--dialog-bg` | `var(--color-bg-raised)` | Dialogs |
| `--dialog-fg` | `var(--color-fg)` |  |
| `--dialog-border` | `var(--color-border)` |  |
| `--dialog-radius` | `var(--r-lg)` |  |
| `--dialog-shadow` | `var(--elev-3)` |  |
| `--dialog-padding` | `var(--space-20)` |  |
| `--dialog-gap` | `var(--space-12)` |  |
| `--dialog-title-size` | `var(--font-size-md)` |  |
| `--dialog-title-weight` | `var(--weight-semibold)` |  |
| `--dialog-scrim` | `var(--color-bg-scrim)` |  |
| `--dialog-z` | `var(--z-dialog)` |  |
| `--tone-neutral-fg` | `var(--color-fg-muted)` | Tones: chips, badges and inline status. Info is the accent; there is no separate info hue. |
| `--tone-neutral-bg` | `var(--color-bg-controls)` |  |
| `--tone-info-fg` | `var(--color-accent-text)` |  |
| `--tone-info-bg` | `var(--color-accent-subtle)` |  |
| `--tone-success-fg` | `var(--color-success)` |  |
| `--tone-success-bg` | `color-mix(in srgb, var(--color-success) 16%, transparent)` |  |
| `--tone-warning-fg` | `var(--color-warning)` |  |
| `--tone-warning-bg` | `color-mix(in srgb, var(--color-warning) 16%, transparent)` |  |
| `--tone-danger-fg` | `var(--color-danger)` |  |
| `--tone-danger-bg` | `var(--color-danger-subtle)` |  |
| `--chip-selected-border` | `var(--color-accent-solid)` |  |
| `--chip-selected-ring` | `inset 0 0 0 1px var(--chip-selected-border)` |  |
| `--review-agent` | `var(--color-agent)` | Agent edit review (spec 142): block rules, word marks, agent accent. |
| `--review-rule-width` | `var(--space-2)` |  |
| `--review-added-fg` | `var(--color-success)` |  |
| `--review-added-bg` | `color-mix(in srgb, var(--color-success) 10%, transparent)` |  |
| `--review-removed-fg` | `var(--color-danger)` |  |
| `--review-removed-bg` | `var(--color-danger-subtle)` |  |
| `--review-changed-rule` | `var(--color-warning)` |  |
| `--review-changed-bg` | `color-mix(in srgb, var(--color-warning) 8%, transparent)` |  |
| `--review-conflict-rule` | `var(--color-danger)` |  |
| `--review-agent-bg` | `color-mix(in srgb, var(--color-agent) 8%, transparent)` |  |
| `--toast-shadow` | `0 4px 12px var(--shadow-color)` | Shadows off the elev scale: toast, link autocomplete, emoji picker, current find match. |
| `--autocomplete-shadow` | `0 4px 12px var(--shadow-color)` |  |
| `--emoji-picker-shadow` | `0 8px 32px var(--shadow-color), 0 2px 8px var(--shadow-color-soft)` |  |
| `--search-result-current-ring` | `0 0 0 1px var(--search-result-current-shadow)` |  |

### Code colours

Code block and syntax colours, light and dark.

Source: `src/webview/shared/themes/code.css`.

| Token | Value | Theme | Note |
|---|---|---|---|
| `--code-bg` | `#f6f8fa` |  |  |
| `--code-fg` | `#24292f` |  |  |
| `--code-border` | `#d0d7de` |  |  |
| `--code-comment` | `#636c76` |  |  |
| `--code-keyword` | `#cf222e` |  |  |
| `--code-string` | `#0a3069` |  |  |
| `--code-number` | `#0550ae` |  |  |
| `--code-function` | `#8250df` |  |  |
| `--code-symbol` | `#953800` |  |  |
| `--code-tag` | `#116329` |  |  |
| `--code-addition-fg` | `#116329` |  |  |
| `--code-addition-bg` | `rgba(17, 99, 41, 0.15)` |  |  |
| `--code-deletion-fg` | `#cf222e` |  |  |
| `--code-deletion-bg` | `rgba(207, 34, 46, 0.15)` |  |  |
| `--code-bg` | `#161b22` | dark |  |
| `--code-fg` | `#e6edf3` | dark |  |
| `--code-border` | `#30363d` | dark |  |
| `--code-comment` | `#8b949e` | dark |  |
| `--code-keyword` | `#ff7b72` | dark |  |
| `--code-string` | `#a5d6ff` | dark |  |
| `--code-number` | `#79c0ff` | dark |  |
| `--code-function` | `#d2a8ff` | dark |  |
| `--code-symbol` | `#ffa657` | dark |  |
| `--code-tag` | `#7ee787` | dark |  |
| `--code-addition-fg` | `#7ee787` | dark |  |
| `--code-addition-bg` | `rgba(126, 231, 135, 0.15)` | dark |  |
| `--code-deletion-fg` | `#ff7b72` | dark |  |
| `--code-deletion-bg` | `rgba(255, 123, 114, 0.15)` | dark |  |

### Graph (always dark)

The knowledge graph canvas; never flips with the Flow theme.

Source: `src/webview/shared/themes/graph.css`.

| Token | Value | Note |
|---|---|---|
| `--graph-bg` | `var(--color-bg)` |  |
| `--graph-node` | `var(--color-accent)` |  |
| `--graph-label-muted` | `var(--color-fg-muted)` | Labels (spec 130): unfocused, focused (hover/selection), missing note. |
| `--graph-label-active` | `var(--color-fg)` |  |
| `--graph-label-missing` | `var(--graph-missing)` |  |
| `--graph-link` | `var(--color-fg-subtle)` |  |
| `--graph-accent` | `var(--color-warning)` |  |
| `--graph-missing` | `var(--color-danger)` | Missing notes (spec 130): dashed ring, edge and legend swatch. |
| `--graph-tag` | `var(--hljs-color-symbol)` |  |
| `--graph-attachment` | `var(--text-color-orange)` |  |
| `--graph-image` | `var(--color-agent)` |  |
| `--graph-folder` | `var(--text-color-brown)` | Folder and workspace-root nodes in the Folders view (spec 171). |
| `--graph-link-active` | `var(--color-fg-link)` | Highlighted links: outbound from the focused note, and backlinks into it. |
| `--graph-backlink` | `var(--color-warning)` |  |
| `--graph-node-icon` | `var(--color-bg)` | Node icon/ink drawn on top of a node fill. |
| `--graph-palette-blue` | `var(--hljs-color-title)` | Categorical palette for "Color by: Folder" and colour groups, in order. |
| `--graph-palette-violet` | `var(--hljs-color-keyword)` |  |
| `--graph-palette-green` | `var(--hljs-color-string)` |  |
| `--graph-palette-orange` | `var(--hljs-color-symbol)` |  |
| `--graph-palette-teal` | `var(--hljs-color-literal)` |  |
| `--graph-palette-pink` | `var(--text-color-pink)` |  |
| `--graph-palette-yellow` | `var(--color-warning)` |  |
| `--graph-palette-sky` | `var(--text-color-blue)` |  |
| `--graph-palette-other` | `var(--color-fg-subtle)` | Folders beyond the palette share this colour. |
| `--graph-font` | `var(--font-sans, system-ui, sans-serif)` |  |

<!-- END GENERATED: design-tokens -->
