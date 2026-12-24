/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * ProseMirror decoration plugin for panels-mode table cells.
 *
 * A panel cell is an ordinary table cell (any block content: paragraphs,
 * headings, lists...) plus an optional icon stored in the `panelIcon` cell
 * attribute (see panelCellIcon.ts for the markdown form). This plugin only
 * decorates:
 *  - the table, with `data-display-mode="panels"` (reaches the real DOM
 *    regardless of which table nodeView wins — see extensions/panels.css);
 *  - each cell, with `--panel-col-base` / `--panel-row-step` custom
 *    properties from its (row, column) position: the column picks one of the
 *    palette base colors (tokens.css `--panel-col-1..5`), the row index sets
 *    how much lighter it is than the top row. Columns past the palette fall
 *    back to `--editor-bg`;
 *  - each cell, with one icon widget placed before its first block. The
 *    widget is the icon picker trigger (every icon set — codicons, Phosphor,
 *    Font Awesome — plus "Remove icon"); a default "+" glyph shows until an
 *    icon is chosen. extensions/panels.css lifts it out of flow into a left
 *    column and pads the cell so content never wraps beneath it.
 *
 * Uses TipTap core's `addDecorations()` API (the house pattern — see
 * `blockGapIndicator.ts`): the default "document" update strategy only
 * recomputes on `docChanged`, and widget decorations keep their mounted DOM
 * node across a rebuild while their `key` is unchanged — both are required
 * for the widget to survive the mousedown-then-click sequence a real browser
 * fires.
 *
 * Purely presentational — contributes no schema and intercepts no markdown
 * tokens, so it is registered alongside other decoration-only extensions
 * (see src/webview/extensions/index.ts, EXTENSIONS_AFTER_GAPCURSOR).
 */

import { Decoration, Extension } from "@tiptap/core";
import { ICON_SET_IDS } from "../../shared/iconRef";
import { renderIcon } from "../core/iconSets";
import { showIconPicker } from "../utils/iconPicker";
import type { TipTapPlugin } from "../core/tipTapPlugin";
import type { Editor } from "@tiptap/core";
import type { EditorState } from "@tiptap/pm/state";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

/** Default picker-affordance glyph when a cell has no icon set yet. */
const DEFAULT_ICON_GLYPH = "add";

/**
 * Per-column base-color tokens (defined in tokens.css). Column `i` (0-based)
 * uses `PANEL_COLUMN_TOKENS[i]` as its row-0 base color; each row below is a
 * lighter tint of it (extensions/panels.css blends toward white by row index).
 * Columns past the end of this list fall back to the editor background.
 */
const PANEL_COLUMN_TOKENS = [
  "--panel-col-1",
  "--panel-col-2",
  "--panel-col-3",
  "--panel-col-4",
  "--panel-col-5",
] as const;

/**
 * Length of a cell's title line when it is written inline: a first
 * paragraph `Title<br>Body` (the GFM form a pipe-table cell needs). 0 when
 * the first block holds no hard break; a separate title block is matched
 * by CSS in panels.css instead.
 */
function panelTitleLineLength(cell: ProseMirrorNode): number {
  const first = cell.firstChild;
  if (!first || first.type.name !== "paragraph") return 0;
  let end = -1;
  first.forEach((child, offset) => {
    if (end < 0 && child.type.name === "hardBreak") end = offset;
  });
  return end;
}

function buildDecorations(state: EditorState, editor: Editor): Decoration[] {
  const decorations: Decoration[] = [];
  const doc = state.doc;

  doc.descendants((table, tablePos) => {
    if (table.type.name !== "table" || table.attrs.displayMode !== "panels") {
      return true;
    }

    // `prosemirror-tables`'s `columnResizing` plugin installs its own
    // competing nodeView for "table" (production's `resizable: true`
    // config activates it), which drops the `displayMode` HTMLAttributes
    // that `renderHTML` would otherwise produce. Decorations are applied
    // by the EditorView's rendering layer independent of which nodeView
    // constructed the DOM element, so set the attribute here to reach the
    // real DOM regardless of which nodeView wins.
    decorations.push(
      Decoration.Node(tablePos, tablePos + table.nodeSize, {
        "data-display-mode": "panels",
      }),
    );

    table.forEach((row, rowOffset, rowIndex) => {
      row.forEach((cell, cellOffsetWithinRow, colIndex) => {
        if (
          cell.type.name !== "tableCell" &&
          cell.type.name !== "tableHeader"
        ) {
          return;
        }
        // +1 into the table's own open tag, +1 into the row's own open tag,
        // reaching the position right before the cell's own opening token.
        const cellStart = tablePos + 1 + rowOffset + 1 + cellOffsetWithinRow;

        // Per-column base color + per-row lightening step. Columns past the
        // configured palette fall back to the editor background with no
        // lightening (step 0), so they read as plain background cells.
        const columnToken = PANEL_COLUMN_TOKENS[colIndex];
        const baseColor = columnToken
          ? `var(${columnToken})`
          : "var(--editor-bg)";
        const rowStep = columnToken ? rowIndex : 0;
        decorations.push(
          Decoration.Node(cellStart, cellStart + cell.nodeSize, {
            style: `--panel-col-base: ${baseColor}; --panel-row-step: ${rowStep}`,
          }),
        );

        const titleEnd = panelTitleLineLength(cell);
        if (titleEnd > 0) {
          decorations.push(
            Decoration.Inline(cellStart + 2, cellStart + 2 + titleEnd, {
              class: "panel-title",
            }),
          );
        }

        const icon = (cell.attrs.panelIcon as string | null) ?? null;
        decorations.push(
          Decoration.Widget(
            cellStart + 1,
            (_view, getPos) => {
              const iconBtn = document.createElement("button");
              iconBtn.className = "panel-icon-col";
              iconBtn.type = "button";
              iconBtn.title = "Pick an icon";
              iconBtn.appendChild(
                renderIcon(icon ?? DEFAULT_ICON_GLYPH, "panel-icon-glyph"),
              );
              // Both mousedown AND click need preventDefault (house pattern —
              // see blockGapIndicator.ts and sharedTableOps.ts): a real
              // browser's mousedown triggers ProseMirror's selection-sync
              // transaction before click, which could tear down this button
              // mid-click. `stopPropagation` keeps the mousedown from reaching
              // the EditorView's own handler (`posAtCoords` is unavailable in
              // jsdom).
              iconBtn.addEventListener("mousedown", (e) => {
                e.preventDefault();
                e.stopPropagation();
              });
              const setPanelIcon = (panelIcon: string | null): void => {
                // Resolve the cell FRESH at pick time: the picker may stay
                // open while the document changes. `getPos()` is this
                // widget's current, mapping-tracked position, right inside
                // its cell.
                const widgetPos = getPos();
                if (widgetPos === undefined) return;
                const cellPos = widgetPos - 1;
                const current = editor.state.doc.nodeAt(cellPos);
                if (!current) return;
                editor.view.dispatch(
                  editor.state.tr.setNodeMarkup(cellPos, undefined, {
                    ...current.attrs,
                    panelIcon,
                  }),
                );
              };
              iconBtn.addEventListener("click", (e) => {
                e.preventDefault();
                showIconPicker(iconBtn, {
                  sets: ICON_SET_IDS,
                  context: "panels",
                  current: icon,
                  allowRemove: icon != null,
                  onSelect: (pickedIconId) => setPanelIcon(pickedIconId),
                  onRemove: () => setPanelIcon(null),
                });
              });
              return iconBtn;
            },
            // The key carries the icon: `render` only re-runs when it
            // changes, so an icon swap must change it to remount the glyph.
            { key: `panel-icon-col-${cellStart}-${icon ?? "none"}`, side: -1 },
          ),
        );
      });
    });

    return true;
  });

  return decorations;
}

export const PanelsCellDecorations = Extension.create({
  name: "panelsCellDecorations",

  addDecorations() {
    return {
      // Read `state` from the `create()` argument, not `editor.state` —
      // during `create()`, the editor's view state has not finished
      // updating yet, so `editor.state` would point at the pre-transaction
      // document (see DecorationCreateProps's doc comment in @tiptap/core).
      create: ({ editor, state }) => buildDecorations(state, editor),
    };
  },
});

export const plugin: TipTapPlugin = {
  name: "panelsCellDecorations",
  build(_ctx) {
    return PanelsCellDecorations;
  },
};
