// src/webview/extensions/tableCellAttributes.ts
//
// Shared node-attribute definitions for tableCell/tableHeader:
//
//  - `panelIcon` — icon id of a panels-mode cell.
//  - `bgColor`   — dynamic per-cell background colour.
//
// Intended usage: `TableCell.extend({ addAttributes: tableCellAttributes })`.
// TipTap invokes addAttributes() with `this` bound to the extension
// instance, so `this.parent?.()` below merges in the base node's own
// attributes (colspan/rowspan/colwidth for table cells). Skipping that
// merge — e.g. writing `addAttributes() { return { panelIcon: ... } }` — wipes
// out colspan/rowspan entirely, which silently breaks prosemirror-tables'
// TableMap construction (it reads colspan to size the map) and makes
// structural commands like deleteRow/addColumnAfter throw "No cell with
// offset N found". Calling this function directly (no `this`, e.g. in a
// unit test) is also safe — `this?.parent?.()` is undefined and merges to
// nothing.
export function tableCellAttributes(
  this: {
    parent?: () => Record<string, unknown>;
  } | void,
) {
  return {
    ...this?.parent?.(),
    // Icon id of a panels-mode cell's icon — `check` or `ph:rocket-bold` (see
    // panelCellIcon.ts for the `:check:` / `:icon[set:name]:` first-line
    // markdown forms). Inert on cells of ordinary tables.
    panelIcon: {
      default: null as string | null,
      parseHTML: (el: HTMLElement) =>
        el.getAttribute("data-panel-icon") || null,
      renderHTML: (attrs: { panelIcon?: string | null }) =>
        attrs.panelIcon ? { "data-panel-icon": attrs.panelIcon } : {},
    },
    // Genuinely dynamic per-cell color, formerly sourced from IronCalc
    // styling for the now-removed inline table mirror — set via an inline
    // style, the documented exception in harness/docs/DESIGN.md's "Inline style
    // rule" for runtime values that can't be known ahead of time as a
    // static design token.
    bgColor: {
      default: null as string | null,
      parseHTML: (el: HTMLElement) => el.style.backgroundColor || null,
      renderHTML: (attrs: { bgColor?: string | null }) =>
        attrs.bgColor ? { style: `background-color: ${attrs.bgColor}` } : {},
    },
  };
}
