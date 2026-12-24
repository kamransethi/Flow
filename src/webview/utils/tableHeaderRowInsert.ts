/**
 * "Insert row above" with the header-row rule of spec 135, kept apart from the
 * menu actions so the table editor commands (core/tableCommands.ts) and the
 * action lists can both use it.
 */

import type { Editor } from "@tiptap/core";

/** True when the selection is in a table's header row (every cell a `tableHeader`). */
export function isSelectionInHeaderRow(editor: Editor): boolean {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type.name !== "tableRow") continue;
    if ($from.index(depth - 1) !== 0 || node.childCount === 0) return false;
    let allHeaders = true;
    node.forEach((cell) => {
      if (cell.type.name !== "tableHeader") allHeaders = false;
    });
    return allHeaders;
  }
  return false;
}

/**
 * "Insert row above". In the header row the new row goes directly below the
 * header instead (spec 135): a Markdown table has exactly one header row, so a
 * row above it would demote the header on save.
 */
export function insertRowAbove(editor: Editor): boolean {
  return isSelectionInHeaderRow(editor)
    ? editor.commands.addRowAfter()
    : editor.commands.addRowBefore();
}
