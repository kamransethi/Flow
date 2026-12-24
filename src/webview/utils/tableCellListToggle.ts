/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import type { Editor } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { Fragment } from "@tiptap/pm/model";
import { CellSelection } from "@tiptap/pm/tables";

export type ListKind = "bulletList" | "orderedList";

function cellIsFullyListType(cell: PmNode, listKind: ListKind): boolean {
  return cell.childCount === 1 && cell.firstChild?.type.name === listKind;
}

/**
 * Toggles a bullet/ordered list across every cell in a `CellSelection`.
 * ProseMirror's built-in toggleBulletList/toggleOrderedList only look at
 * `selection.$from`/`$to` — a single range — so with a CellSelection
 * spanning multiple rows/cells, only the anchor cell's content ever changes.
 * This iterates every selected cell (`CellSelection.forEachCell`) and
 * wraps/unwraps each cell's top-level blocks independently in one transaction.
 *
 * Returns false (no-op) when the current selection isn't a CellSelection —
 * callers should fall back to the standard `editor.commands.toggleBulletList()`
 * for ordinary text selections.
 */
export function toggleListAcrossCellSelection(
  editor: Editor,
  listKind: ListKind,
): boolean {
  const { state } = editor;
  const { selection } = state;
  if (!(selection instanceof CellSelection)) return false;

  const listType = state.schema.nodes[listKind];
  const listItemType = state.schema.nodes.listItem;
  const paragraphType = state.schema.nodes.paragraph;
  if (!listType || !listItemType || !paragraphType) return false;

  const cells: { pos: number; node: PmNode }[] = [];
  selection.forEachCell((node, pos) => cells.push({ pos, node }));
  if (cells.length === 0) return false;

  const shouldRemove = cells.every(({ node }) =>
    cellIsFullyListType(node, listKind),
  );

  const { tr } = state;
  // Process back-to-front so earlier cells' positions stay valid without remapping.
  const orderedCells = [...cells].sort((a, b) => b.pos - a.pos);

  for (const { pos, node: cell } of orderedCells) {
    const from = pos + 1;
    const to = pos + cell.nodeSize - 1;

    let newContent: Fragment;
    if (shouldRemove) {
      const listNode = cell.firstChild;
      const blocks: PmNode[] = [];
      listNode?.forEach((item) => {
        item.forEach((block) => blocks.push(block));
      });
      newContent = Fragment.from(
        blocks.length > 0 ? blocks : [paragraphType.createAndFill()!],
      );
    } else {
      const items: PmNode[] = [];
      cell.forEach((block) => {
        if (
          block.type.name === "bulletList" ||
          block.type.name === "orderedList"
        ) {
          block.forEach((item) =>
            items.push(listItemType.create(item.attrs, item.content)),
          );
        } else {
          items.push(listItemType.create(null, block));
        }
      });
      newContent = Fragment.from([listType.create(null, items)]);
    }

    tr.replaceWith(from, to, newContent);
  }

  editor.view.dispatch(tr);
  return true;
}
