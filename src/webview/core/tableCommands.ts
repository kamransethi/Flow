/**
 * Table editor commands (ADR 0013, spec 138): row, column and table actions
 * as registry commands. Label, icon, danger flag and disabled reason live in
 * `src/shared/editorCommandMeta.ts`; this file holds only the behaviour and
 * the `isEnabled` / `isActive` predicates, so the toolbar Table menu, the
 * selection bar and the right-click menu cannot drift apart.
 */

import type { Editor } from "@tiptap/core";
import { CellSelection, findTable, TableMap } from "@tiptap/pm/tables";
import type { Node as PMNode } from "@tiptap/pm/model";
import { registerEditorCommand } from "./editorCommands";
import { emitExtensionEvent } from "./extensionEventBus";
import { insertRowAbove } from "../utils/tableHeaderRowInsert";
import {
  getSelectedTableRange,
  moveSelectedTableColumn,
  moveSelectedTableRow,
  sortTableByColumn,
} from "../utils/tableOperationActions";

type Align = "left" | "center" | "right";

const inTable = (editor: Editor): boolean => editor.isActive("table");

/** True when the selection is in a table shown as panels. */
function inPanels(editor: Editor): boolean {
  const table = findTable(editor.state.selection.$from);
  return table?.node.attrs.displayMode === "panels";
}

/** The header row stays first, so the first body row is row 1. */
const FIRST_BODY_ROW = 1;

function canMoveRow(editor: Editor, dir: "up" | "down"): boolean {
  const r = inTable(editor) ? getSelectedTableRange(editor) : null;
  if (!r) return false;
  // Moving the header row would demote it on save.
  if (r.rowStart < FIRST_BODY_ROW) return false;
  return dir === "up" ? r.rowStart > FIRST_BODY_ROW : r.rowEnd < r.rowCount - 1;
}

function canMoveColumn(editor: Editor, dir: "left" | "right"): boolean {
  const r = inTable(editor) ? getSelectedTableRange(editor) : null;
  if (!r) return false;
  return dir === "left" ? r.columnStart > 0 : r.columnEnd < r.columnCount - 1;
}

/** Alignment of the column under the cursor, read from its first-row cell. */
function columnAlign(editor: Editor): Align | null {
  if (!inTable(editor)) return null;
  const r = getSelectedTableRange(editor);
  const table = findTable(editor.state.selection.$from);
  if (!r || !table) return null;
  const map = TableMap.get(table.node);
  const cellPos = map.map[r.columnStart];
  const cell = table.node.nodeAt(cellPos);
  const align = cell?.attrs.align;
  return align === "left" || align === "center" || align === "right"
    ? align
    : null;
}

/** Sets `align` on every cell of the selected column(s), header included. */
function setColumnAlign(editor: Editor, align: Align): void {
  const r = getSelectedTableRange(editor);
  const table = findTable(editor.state.selection.$from);
  if (!r || !table) return;
  const map = TableMap.get(table.node);
  const tableStart = table.start;
  const { tr } = editor.state;
  const seen = new Set<number>();
  for (let col = r.columnStart; col <= r.columnEnd; col++) {
    for (let row = 0; row < map.height; row++) {
      const rel = map.map[row * map.width + col];
      if (seen.has(rel)) continue;
      seen.add(rel);
      const node = table.node.nodeAt(rel);
      if (!node) continue;
      tr.setNodeMarkup(tableStart + rel, undefined, { ...node.attrs, align });
    }
  }
  editor.view.dispatch(tr);
}

function isHeaderRowOn(editor: Editor): boolean {
  if (!inTable(editor)) return false;
  const table = findTable(editor.state.selection.$from);
  const first = table?.node.firstChild;
  if (!first || first.childCount === 0) return false;
  let all = true;
  first.forEach((cell: PMNode) => {
    if (cell.type.name !== "tableHeader") all = false;
  });
  return all;
}

/** Empties every selected cell and keeps the table shape. */
function clearSelectedCells(editor: Editor): void {
  const sel = editor.state.selection;
  if (!(sel instanceof CellSelection)) return;
  const { tr, schema } = editor.state;
  const cells: Array<{ node: PMNode; pos: number }> = [];
  sel.forEachCell((node, pos) => cells.push({ node, pos }));
  // Last cell first, so earlier positions stay valid.
  for (const { node, pos } of cells.reverse()) {
    tr.replaceWith(
      pos + 1,
      pos + node.nodeSize - 1,
      schema.nodes.paragraph.create(),
    );
  }
  editor.view.dispatch(tr);
}

registerEditorCommand({
  id: "row.insertAbove",
  isEnabled: inTable,
  run: (editor) => void insertRowAbove(editor),
});
registerEditorCommand({
  id: "row.insertBelow",
  isEnabled: inTable,
  run: (editor) => void editor.commands.addRowAfter(),
});
registerEditorCommand({
  id: "row.moveUp",
  isEnabled: (editor) => canMoveRow(editor, "up"),
  run: (editor) => void moveSelectedTableRow(editor, "up"),
});
registerEditorCommand({
  id: "row.moveDown",
  isEnabled: (editor) => canMoveRow(editor, "down"),
  run: (editor) => void moveSelectedTableRow(editor, "down"),
});
registerEditorCommand({
  id: "row.delete",
  isEnabled: inTable,
  run: (editor) => void editor.commands.deleteRow(),
});

registerEditorCommand({
  id: "column.insertLeft",
  isEnabled: inTable,
  run: (editor) => void editor.commands.addColumnBefore(),
});
registerEditorCommand({
  id: "column.insertRight",
  isEnabled: inTable,
  run: (editor) => void editor.commands.addColumnAfter(),
});
registerEditorCommand({
  id: "column.moveLeft",
  isEnabled: (editor) => canMoveColumn(editor, "left"),
  run: (editor) => void moveSelectedTableColumn(editor, "left"),
});
registerEditorCommand({
  id: "column.moveRight",
  isEnabled: (editor) => canMoveColumn(editor, "right"),
  run: (editor) => void moveSelectedTableColumn(editor, "right"),
});
registerEditorCommand({
  id: "column.delete",
  isEnabled: inTable,
  run: (editor) => void editor.commands.deleteColumn(),
});

const ALIGN_COMMANDS: ReadonlyArray<
  readonly [
    "column.alignLeft" | "column.alignCentre" | "column.alignRight",
    Align,
  ]
> = [
  ["column.alignLeft", "left"],
  ["column.alignCentre", "center"],
  ["column.alignRight", "right"],
];
for (const [id, align] of ALIGN_COMMANDS) {
  registerEditorCommand({
    id,
    isEnabled: inTable,
    isActive: (editor) => columnAlign(editor) === align,
    run: (editor) => setColumnAlign(editor, align),
  });
}

registerEditorCommand({
  id: "table.sortAscending",
  isEnabled: inTable,
  run: (editor) => sortTableByColumn(editor, true),
});
registerEditorCommand({
  id: "table.sortDescending",
  isEnabled: inTable,
  run: (editor) => sortTableByColumn(editor, false),
});
registerEditorCommand({
  id: "table.headerRow",
  isEnabled: inTable,
  isActive: isHeaderRowOn,
  run: (editor) => void editor.commands.toggleHeaderRow(),
});
registerEditorCommand({
  id: "table.exportCsv",
  isEnabled: inTable,
  run: () => emitExtensionEvent("exportTableCsv"),
});
registerEditorCommand({
  id: "table.toPanels",
  isEnabled: (editor) => inTable(editor) && !inPanels(editor),
  run: (editor) => void editor.commands.convertTableToPanels(),
});
registerEditorCommand({
  id: "table.toTable",
  isEnabled: (editor) => inTable(editor) && inPanels(editor),
  run: (editor) => void editor.commands.convertPanelsToTable(),
});
registerEditorCommand({
  id: "table.clearCells",
  isEnabled: (editor) => editor.state.selection instanceof CellSelection,
  run: clearSelectedCells,
});
registerEditorCommand({
  id: "table.delete",
  isEnabled: inTable,
  run: (editor) => void editor.commands.deleteTable(),
});
