---
id: "0006"
title: "Webview UI construction"
status: active
date: "2026-06-23"
---

# ADR 0006 — Webview UI construction

## Rule

Build new webview UI with `DialogSystem.open()` and plain view functions that return DOM. React only on surfaces it already owns, and `innerHTML` only with every interpolated value escaped. Every dialog, button, field, status line, menu, popover and panel header uses a shared component.

### Floating pickers and dropdowns

Append any floating picker or dropdown to `document.body` and position it with `position: fixed` from `anchor.getBoundingClientRect()`. Never nest it inside the trigger's container.

```typescript
const rect = anchor.getBoundingClientRect();
dropdown.style.position = "fixed";
dropdown.style.top = `${rect.bottom + 4}px`;
dropdown.style.left = `${rect.left}px`;
document.body.appendChild(dropdown);
```

- The dropdown's CSS class sets only visual properties (background, border, shadow, `z-index: var(--z-dropdown)`), never position or offsets.
- Close-on-outside-click checks `dropdown.contains(e.target)`.
- Call only on rendered anchors; `getBoundingClientRect` returns zeros for `display: none`.
- Reference implementations: `showCategoryDropdown` in `src/webview/utils/categoryStyles.ts` and `src/webview/utils/codiconPicker.ts`.
- Input-anchored autocomplete inside a `.dialog` uses the shared `createPositionedDropdown` in `src/webview/core/positionedDropdown.ts` instead, which clips to the dialog panel and falls back to viewport-fixed outside one. <!-- lint-docs-ignore -->

### Surfaces and escaping

1. Dialogs, menus and in-editor UI use `DialogSystem.open()` and view functions. Menus keep `MenuBuilder`; cursor-anchored popovers keep `createPositionedDropdown`.
2. React is allowed only on the settings chrome, the toolbar and the diagram panels. A new surface does not start in React.
3. `innerHTML` assignment may interpolate a value only through `escapeHtml(...)` (`src/webview/utils/escapeHtml.ts`) as the whole expression. Raw `` innerHTML = `...${value}...` `` is rejected.
4. The rule is for new code. Existing code moves when a change touches it.

### Shared components

There is one stylesheet for shared components, in `src/webview/shared/ui/*.css` (entry `index.css`), imported by the editor, Settings and graph bundles.

- **React surfaces** (Settings, panels, toolbar) use `src/webview/components/<Name>.tsx`: `Button`, `IconButton`, `Icon`, `Badge`/`Chip`, `Spinner`, `Field`/`Input`/`Select`/`Textarea`, `InlineStatus`/`InlineProgress`/`InlineError`, `EmptyState`, `PanelStatus`, `Dialog`, `Menu`/`MenuItem`/`MenuButton`, `Popover`, `HoverCard`, `Tooltip`, `FloatingBar`, `SidePanel`, `PanelShell`, `SettingRow`, `ConnectionRow`, `UnsavedBar`, `ToneStatus`.
- **Imperative surfaces** (ProseMirror node views, feature modules) use the DOM builders `core/uiDomButtons.ts`, `uiDomFields.ts`, `uiDomOverlays.ts`, `uiDomPanels.ts`. They share the model (`core/uiButtonModel.ts`) and class names with the React components, so both render the same.
- **Dialogs** open through `DialogSystem.openForm` (fields, validation, async submit), `DialogSystem.form` or `DialogSystem.confirm`. They use the native `<dialog>` element: footer `[Destructive] ... [Cancel][Secondary][Primary]`, one primary, Escape and the close button cancel, a backdrop click does nothing, a disabled primary shows why, and an async failure shows an `InlineError` without closing.
- **Class names** are flat and hyphenated, `ui-*` (`ui-button`, `ui-field`, `ui-dialog-footer`). `lint:css` bans BEM (`__`, `--`) selectors.
- **Danger** is red text on transparent. Only the final confirm of a destructive confirmation dialog is solid (`Button` `solid`).
- Tests that open a dialog in jsdom call `installDialogPolyfill()` from `src/__tests__/helpers/dialogPolyfill.ts`.
- Combobox (`core/uiDomCombobox.ts`, `components/Combobox.tsx`), the number field (`core/numberField.ts`, `NumberInput`, dialog field `type: "number"`), `InlineStatus` tones, chip tones and `DialogFormOptions.mode: "info"` are shared. Checkbox, radio, switch, slider, segmented control and tabs are shared (`core/uiControlModel.ts`, `core/uiDomControls.ts`, `shared/ui/control.css`, `segmented.css`). The link dialog's file and heading autocomplete still uses the legacy `.link-dialog-autocomplete*` classes; it moves to the combobox when its file-search picker does.

## Enforcement

Rule 3: `npm run lint:arch` rule `innerhtml-unescaped`, with a shrink-only baseline in `harness/checks/baselines/architecture-baseline.json`. Rules 1 and 2 and the portal pattern: review only. Shared components: component unit tests under `src/__tests__/ui` and `src/__tests__/webview`, `src/__tests__/helpers/flowDialogContract.ts` (footer order, one primary, Escape, backdrop) for every migrated dialog, `npm run lint:css` (tokens, no BEM), `lint:arch` (`innerHTML` ratchet), and the component gallery visual spec in Flow light and Flow dark.

## Why

The meta bar sits inside ancestors with `overflow: hidden`, which clipped dropdowns positioned `absolute` inside the trigger; a body-level fixed element is immune to ancestor overflow and transforms. The webview built UI three ways with no rule for choosing, and unescaped interpolation into `innerHTML` is an XSS and breakage risk; escaping at the point of interpolation removes the risk without a rewrite. Dialogs, Settings and panels each had their own buttons, spinners and status lines, so the same action looked different in each place; one shared set driven by Flow tokens makes a redesign a change in one file and the gallery makes drift visible in review.

## Consequences

- An open dropdown does not follow its anchor if the page scrolls, and it is detached from the trigger's DOM subtree, so delegated ancestor listeners will not see its events.
- Surfaces that mix React and DOM are not flagged; only new surfaces are constrained.
- New UI starts from the catalog in `harness/docs/DESIGN.md` § 7. A missing component is added to the shared set, not built locally.
- Legacy classes (`.btn*`, `.field*`, `.input`, `.select`, `.spinner`, `.dialog-*`) are deleted as their last user migrates.

## Alternatives rejected

- `position: absolute` plus `overflow: visible` up the ancestor chain: fragile, touches structural layout CSS. A shared overlay element as portal target: an extra singleton with no advantage over `body`.
- React everywhere: rewrites many dialogs for no user-visible gain. Plain DOM everywhere: the toolbar, settings and diagram panels are stateful and working in React.
- Ban `innerHTML` outright: static markup and icons are a fair use.
- React-only components: ProseMirror node views and feature modules are imperative and cannot mount React cheaply. BEM class names: banned by `lint:css`. A third-party component library: adds a dependency and a second look next to the Flow tokens.
