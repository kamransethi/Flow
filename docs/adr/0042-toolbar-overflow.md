---
id: "0042"
title: "One measured overflow contract for every toolbar and panel header"
status: active
date: 2026-12-29
related: ["0004", "0006", "0013", "0014"]
---

# ADR 0042 — One measured overflow contract for every toolbar and panel header

## Rule

Every Flow toolbar, panel header, page header and floating action bar fits its own container width at every width. Nothing overlaps, clips, or scrolls horizontally, and no action becomes unreachable. Surface-local breakpoint patches are not an acceptable fix.

- **One shared primitive.** The measured-overflow planner proven in the Markdown ribbon (`src/webview/shared/overflow/rankedModel.ts`, consumed by `src/webview/toolbar/overflowModel.ts` and `useOverflow.ts`) is generalised into the shared tiered planner (`src/webview/shared/overflow/tieredModel.ts`) and DOM/React controller (`src/webview/core/panelOverflow.ts`), consumed by `PanelShell` (React and DOM twins). A surface declares its items; it does not write its own folding CSS.
- **Declared items, not slots of arbitrary DOM.** Each item declares id, label, icon, shortcut, group, disabled reason, toggle state, and a priority tier: `commit` (never folds: Save/Apply, Present, overflow trigger), `essential`, `standard`, `secondary`, `decorative` (folds/drops first). Indivisible units (page navigation, zoom −/readout/+) fold and compact as one unit or shed members by tier, never split across the bar and the menu.
- **Degradation ladder, in order:** drop duplicated information — including an explicit non-duplicate filename drop/truncate step (a filename that does not restate the title is `decorative`: it truncates to its bounded width, then drops, with the tooltip/status retaining it, before any control folds) → truncate the single title (ellipsis, tooltip) → drop button labels (icon + tooltip + aria-label remain) → fold `decorative` then `secondary` into the one `⋯` → compact `essential` units (page nav and zoom −/readout/+ compact to icon-only / readout-only / narrower page input at its floor) → fold `standard` → fold `essential` into `⋯` only as a last resort at the floor (~320px), after compaction; essential input-bearing units (page/search/filter inputs) stay visible rather than folding, compacting to their input floor. `commit` actions and the `⋯` trigger never fold and never clip. The primary header never wraps to a second row and never grows in height.
- **One overflow trigger per bar:** a single `⋯` at the end, always visible when the bar has any foldable or auxiliary actions. Folded items appear in it first, in bar order, under their group headings, with label, shortcut, checked and disabled state; auxiliary actions follow as their own section. There is no second overflow affordance (the Markdown ribbon's `»` merges into its `⋯` in Wave 3).
- **Title contract.** One title per header. It is the only freely shrinking element (`min-width: 0`, ellipsis, full text in tooltip). A filename that merely restates the title is never shown beside it; a materially different filename is `decorative` tier, truncates to a bounded width and drops before any control folds, living in the tooltip/status bar when dropped. No title element is `flex: none`.
- **Container width is the signal.** Folding is driven by the bar's own width (`ResizeObserver` on the row, natural widths measured once via an inert probe and cached), never by viewport media queries: a split editor on a large monitor is a narrow bar. Re-measure on font, theme and label changes; zoom/UI-scale re-measure is explicitly deferred to Wave 3. 8px hysteresis on widening so items do not flap.
- **Floor behaviour.** Below the width where `commit` + full `essential` units + `⋯` fit, essential units compact (icon-only, readout-only, narrower page input at its floor) before `standard` folds; `essential` itself folds into `⋯` only as a last resort at the floor (~320px), after compaction, and the trigger itself is never clipped. Focus is preserved across a fold/unfold: if the focused item folds, focus moves to `⋯`; if `⋯` disappears, focus returns to the item.
- **Vendor bars are scoped honestly.** Toolbars Flow does not render (IronCalc in XLSX, Excalidraw, bpmn-js/dmn-js/form-js palettes, OpenFlowKit canvas) are checked live at narrow widths; the ADR promises folding only for Flow-rendered bars and requires a recorded vendor verdict per surface.

## Enforcement

- Pure planner unit tests in `src/__tests__/webview/shared/tieredModel.test.ts` (ladder order, tiers, units, hysteresis, floor compaction, label-drop before fold, commit never folds) and the ribbon's `src/__tests__/webview/toolbar/overflowModel.test.ts`.
- Playwright geometry tests in `src/__tests__/playwright/panel-overflow-geometry.spec.ts` per surface at pane widths 320/480/600/720/900/1024/1280 with a long title: no two header controls overlap, no control is clipped, `scrollWidth <= clientWidth`, every action reachable via bar or `⋯`, commit actions always visible, page input usable, header height constant. Geometry, not screenshots alone — jsdom has no layout and cannot catch this class of bug. Long-path PDF/DOCX/PPTX screenshots at 320/480/720/1280 are captured from the same harness under `specs/249-toolbar-overflow/evidence/screenshots/` and visually checked.
- Architecture test `src/__tests__/architecture/panelOverflow.test.ts`: every `PanelShell` consumer declares overflow items; surface-local `@media`/`@container` rules that hide, wrap or shrink header controls fail.

## Why

The DOCX viewer header overlapped its own controls at full MacBook Pro 14 width when the filename was long: the shared `PanelShell` header was a nowrap flex row whose title name was `flex: none`, whose groups were rigid, and whose only shrinking slots were the primary area and the filename, so rigid slots collided or clipped. PDF alone received a local wrap fix that never propagated; Office, XLSX, HTML outline, graph and diagram headers had no folding at all, and Flow Sheets wrapped into multiple rows. The Markdown ribbon already proved the measured, ranked, hysteresis fold works in split panes; the failure was that it was never made the shared contract.

## Consequences

- Adding a header action requires choosing its tier; that choice is the design review.
- The Markdown ribbon loses its separate `»`; folded tools and auxiliary actions share one `⋯`.
- Some wide-width headers get shorter: duplicated filename and duplicate entry points (e.g. Office Fit beside the zoom menu) go away or fold first.

## Alternatives rejected

- Per-surface media/container breakpoints: viewport is the wrong signal in split editors, and each surface re-derives the same ladder badly.
- Wrapping the header (PDF/Sheets precedent): height jumps, content shifts, and a three-row toolbar on a small pane.
- Horizontal scroll / clip with reachable-by-scroll actions: undiscoverable, and the screenshot bug is precisely silent collision.
- Icon-only everywhere: destroys the product-owner readability Flow is built on; labels drop only when width forces it.
