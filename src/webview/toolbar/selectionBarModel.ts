/**
 * What the selection bar shows for the current selection. The bar is
 * contextual: formatting for text, row and column actions in a table, and
 * size, rename, replace and delete for an image.
 */

import type { Editor } from "@tiptap/core";
import type { Selection } from "@tiptap/pm/state";
import { NodeSelection } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";

export type SelectionBarMode = "text" | "table" | "image";

export function selectionBarModeFor(
  selection: Selection,
): SelectionBarMode | null {
  if (
    selection instanceof NodeSelection &&
    selection.node.type.name === "image"
  ) {
    return "image";
  }
  if (selection instanceof CellSelection) return "table";
  if (selection.empty) return null;
  if (selection instanceof NodeSelection) return null;
  return "text";
}

/**
 * Which bar to show, or null for none. Used by the bubble menu's `shouldShow`
 * and by the bar itself, so the two cannot disagree.
 */
export function selectionBarMode(editor: Editor): SelectionBarMode | null {
  return selectionBarModeFor(editor.state.selection);
}
