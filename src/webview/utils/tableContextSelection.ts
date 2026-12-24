import type { Editor } from "@tiptap/core";
import type { ResolvedPos } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import { CellSelection, TableMap, selectedRect } from "@tiptap/pm/tables";

function resolveCellPosition(
  editor: Editor,
  cell: Element,
): ResolvedPos | null {
  const domPos = editor.view.posAtDOM(cell, 0);
  const $pos = editor.state.doc.resolve(domPos);

  if (
    $pos.nodeAfter?.type.spec.tableRole === "cell" ||
    $pos.nodeAfter?.type.spec.tableRole === "header_cell"
  ) {
    return $pos;
  }

  for (let depth = $pos.depth; depth > 0; depth -= 1) {
    const role = $pos.node(depth).type.spec.tableRole;
    if (role === "cell" || role === "header_cell") {
      return editor.state.doc.resolve($pos.before(depth));
    }
  }

  return null;
}

function selectionContainsCell(editor: Editor, $cell: ResolvedPos): boolean {
  if (!(editor.state.selection instanceof CellSelection)) return false;

  const rect = selectedRect(editor.state);
  const tableStart = $cell.start(-1);
  if (tableStart !== rect.tableStart) return false;

  const cellRect = TableMap.get($cell.node(-1)).findCell(
    $cell.pos - tableStart,
  );
  return (
    cellRect.top >= rect.top &&
    cellRect.bottom <= rect.bottom &&
    cellRect.left >= rect.left &&
    cellRect.right <= rect.right
  );
}

/**
 * Preserve a multi-cell selection when its context menu is opened inside the
 * selected rectangle. Otherwise retarget table commands to the clicked cell.
 */
export function prepareTableContextSelection(
  editor: Editor,
  cell: Element,
): boolean {
  const $cell = resolveCellPosition(editor, cell);
  if (!$cell) return false;
  if (selectionContainsCell(editor, $cell)) return true;

  const selection = TextSelection.near(editor.state.doc.resolve($cell.pos + 1));
  editor.view.dispatch(editor.state.tr.setSelection(selection));
  return true;
}
