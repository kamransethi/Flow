/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * Panels table commands — insert, and toggling `displayMode` between
 * "table" and "panels".
 *
 * Converting is deliberately trivial: a panel IS a table (Task 1's
 * `displayMode` attribute), and the `::: panels` markdown fence is derived
 * automatically from that attribute at save time (panelsTableWrapper.ts) —
 * so flipping the attribute via `setNodeMarkup` is the whole operation, with
 * zero row/cell content changes either way.
 */

import { Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { ResolvedPos } from "@tiptap/pm/model";
import type { TipTapPlugin } from "../core/tipTapPlugin";

// Declaration-merging note: the pre-rebuild `src/webview/extensions/panels.ts`
// (removed in Task 9) used to augment `Commands<ReturnType>` under a `panels`
// key with a different, incompatible command set. That file is gone, but
// this file's commands stay under the distinct `panelsTable` key regardless —
// there's no reason to rename it back now, and keeping a dedicated namespace
// avoids any future collision if another `panels`-named augmentation ever
// reappears.
declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    panelsTable: {
      insertPanelsTable: (rows: number, cols: number) => ReturnType;
      convertTableToPanels: () => ReturnType;
      convertPanelsToTable: () => ReturnType;
    };
  }
}

/** Walks up from a resolved position to find the enclosing `table` node, if any. */
function findEnclosingTable(
  $pos: ResolvedPos,
): { node: ProseMirrorNode; pos: number } | null {
  for (let depth = $pos.depth; depth >= 0; depth -= 1) {
    const node = $pos.node(depth);
    if (node.type.name === "table") {
      return { node, pos: $pos.before(depth) };
    }
  }
  return null;
}

export const PanelsCommands = Extension.create({
  name: "panelsCommands",

  addCommands() {
    return {
      insertPanelsTable:
        (rows: number, cols: number) =>
        ({ chain }) => {
          // Row 0's cells are genuinely `tableHeader` (not `tableCell`) so
          // the GFM structural requirement ("every table has a header row")
          // is met from construction, instead of being synthesized later by
          // tableMarkdownSerializer's header-less-table fallback — that
          // fallback inserts an extra blank header line that GFM re-parses
          // as a real row on reload, duplicating content on every
          // save/reload round-trip (see docs/adr/0019, C1 fix).
          const rowNodes = Array.from({ length: rows }, (_, rowIndex) => ({
            type: "tableRow",
            content: Array.from({ length: cols }, () => ({
              type: rowIndex === 0 ? "tableHeader" : "tableCell",
              content: [{ type: "paragraph" }],
            })),
          }));
          // No `.focus()` here: `insertContent` only needs the current
          // editor selection/state, not actual browser focus, and chaining
          // `.focus()` would make the whole chain's `run()` return `false`
          // whenever the editor has no mounted DOM view to focus (e.g. a
          // headless/test editor) even though the content insert itself
          // succeeds.
          return chain()
            .insertContent({
              type: "table",
              attrs: { displayMode: "panels" },
              content: rowNodes,
            })
            .run();
        },

      convertTableToPanels:
        () =>
        ({ state, dispatch }) => {
          const tableInfo = findEnclosingTable(state.selection.$from);
          if (!tableInfo || tableInfo.node.attrs.displayMode === "panels") {
            return false;
          }
          if (dispatch) {
            dispatch(
              state.tr.setNodeMarkup(tableInfo.pos, undefined, {
                ...tableInfo.node.attrs,
                displayMode: "panels",
              }),
            );
          }
          return true;
        },

      convertPanelsToTable:
        () =>
        ({ state, dispatch }) => {
          const tableInfo = findEnclosingTable(state.selection.$from);
          if (!tableInfo || tableInfo.node.attrs.displayMode !== "panels") {
            return false;
          }
          if (dispatch) {
            dispatch(
              state.tr.setNodeMarkup(tableInfo.pos, undefined, {
                ...tableInfo.node.attrs,
                displayMode: "table",
              }),
            );
          }
          return true;
        },
    };
  },

  // Typed-shortcut auto-convert: mirrors the pre-rebuild `panels.ts`'s own
  // `addKeyboardShortcuts().Enter` (same mechanism, same safety property —
  // inspecting only the caret's own current paragraph, never scanning the
  // document). `addKeyboardShortcuts` is invoked only for an actual Enter
  // key event (a real keystroke, or a test dispatching
  // `editor.commands.enter()`, which routes through the same
  // `keyboardShortcut("Enter")` codepath as a real keydown) — never for
  // typing, pasting, or `setContent`/document load. Returning `false` lets
  // every other Enter behavior (list items, code blocks, ordinary paragraph
  // splits, other extensions' own Enter handlers) proceed untouched.
  addKeyboardShortcuts() {
    return {
      Enter: () => {
        const { state, view } = this.editor;
        const { selection } = state;
        if (!selection.empty) return false;

        const $from = selection.$from;

        const parent = $from.parent;
        if (parent.type.name !== "paragraph") return false;
        if (parent.textContent.trim() !== "::: panels") return false;
        // Only convert when the caret sits at the very end of the typed
        // text — i.e. this Enter is the one that follows finishing the
        // trigger, not a stray Enter pressed mid-edit inside it.
        if ($from.parentOffset !== parent.content.size) return false;

        const tableType = state.schema.nodes.table;
        const rowType = state.schema.nodes.tableRow;
        // Real `tableHeader` cells for row 0 (C1 fix) — see
        // insertPanelsTable's comment above for the full rationale.
        const cellType = state.schema.nodes.tableHeader;
        const paragraphType = state.schema.nodes.paragraph;
        const table = tableType.create(
          { displayMode: "panels" },
          rowType.create({}, [
            cellType.create({}, paragraphType.create()),
            cellType.create({}, paragraphType.create()),
          ]),
        );
        // `$from.before($from.depth)` is the outer start of the paragraph
        // itself (the position right before its opening token); adding its
        // `nodeSize` reaches just past its closing token — together they
        // span exactly the paragraph being replaced, nothing before or
        // after it.
        const paragraphPos = $from.before($from.depth);
        view.dispatch(
          state.tr.replaceWith(
            paragraphPos,
            paragraphPos + parent.nodeSize,
            table,
          ),
        );
        return true;
      },
    };
  },
});

export const plugin: TipTapPlugin = {
  name: "panelsCommands",
  build(_ctx) {
    return PanelsCommands;
  },
};
