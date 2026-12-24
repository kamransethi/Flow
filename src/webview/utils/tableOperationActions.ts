import type { Editor } from "@tiptap/core";
import {
  CellSelection,
  findTable,
  moveTableColumn,
  moveTableRow,
  selectedRect,
  TableMap,
} from "@tiptap/pm/tables";

/** Rows and columns the selection covers, or null outside a table cell. */
export function getSelectedTableRange(editor: Editor): {
  tablePos: number;
  rowStart: number;
  rowEnd: number;
  columnStart: number;
  columnEnd: number;
  rowCount: number;
  columnCount: number;
} | null {
  if (editor.state.selection instanceof CellSelection) {
    const rect = selectedRect(editor.state);
    return {
      tablePos: rect.tableStart - 1,
      rowStart: rect.top,
      rowEnd: rect.bottom - 1,
      columnStart: rect.left,
      columnEnd: rect.right - 1,
      rowCount: rect.map.height,
      columnCount: rect.map.width,
    };
  }

  const { $from } = editor.state.selection;
  const table = findTable($from);
  if (!table) {
    return null;
  }

  let cellStart = -1;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const node = $from.node(depth);
    if (node.type.name === "tableCell" || node.type.name === "tableHeader") {
      cellStart = $from.before(depth);
      break;
    }
  }

  if (cellStart < 0) {
    return null;
  }

  const map = TableMap.get(table.node);
  const relativeCellPos = cellStart - table.pos - 1;
  const cellIndex = map.map.indexOf(relativeCellPos);
  if (cellIndex < 0) {
    return null;
  }

  return {
    tablePos: table.pos,
    rowStart: Math.floor(cellIndex / map.width),
    rowEnd: Math.floor(cellIndex / map.width),
    columnStart: cellIndex % map.width,
    columnEnd: cellIndex % map.width,
    rowCount: map.height,
    columnCount: map.width,
  };
}

function selectMovedRows(
  editor: Editor,
  tablePos: number,
  rowStart: number,
  rowEnd: number,
): void {
  const table = editor.state.doc.nodeAt(tablePos);
  if (!table) return;

  const map = TableMap.get(table);
  const tableStart = tablePos + 1;
  const $anchor = editor.state.doc.resolve(
    tableStart + map.positionAt(rowStart, 0, table),
  );
  const $head = editor.state.doc.resolve(
    tableStart + map.positionAt(rowEnd, map.width - 1, table),
  );
  editor.view.dispatch(
    editor.state.tr.setSelection(CellSelection.rowSelection($anchor, $head)),
  );
}

function selectMovedColumns(
  editor: Editor,
  tablePos: number,
  columnStart: number,
  columnEnd: number,
): void {
  const table = editor.state.doc.nodeAt(tablePos);
  if (!table) return;

  const map = TableMap.get(table);
  const tableStart = tablePos + 1;
  const $anchor = editor.state.doc.resolve(
    tableStart + map.positionAt(0, columnStart, table),
  );
  const $head = editor.state.doc.resolve(
    tableStart + map.positionAt(map.height - 1, columnEnd, table),
  );
  editor.view.dispatch(
    editor.state.tr.setSelection(CellSelection.colSelection($anchor, $head)),
  );
}

// ── Sort helpers ────────────────────────────────────────────────────

function getCellText(row: any, colIndex: number): string {
  if (colIndex >= row.childCount) return "";
  const cell = row.child(colIndex);
  return cell.textContent || "";
}

/**
 * Sort table rows by the column the cursor is in.
 *
 * @param editor - TipTap editor instance
 * @param ascending - true for A→Z / low→high, false for Z→A / high→low
 */
export function sortTableByColumn(editor: Editor, ascending: boolean): void {
  const { $from } = editor.state.selection;
  let cellDepth = -1;
  for (let d = $from.depth; d > 0; d--) {
    const node = $from.node(d);
    if (node.type.name === "tableCell" || node.type.name === "tableHeader") {
      cellDepth = d;
      break;
    }
  }
  if (cellDepth < 0) return;

  let tableDepth = -1;
  for (let d = cellDepth - 1; d > 0; d--) {
    if ($from.node(d).type.name === "tableRow") continue;
    if ($from.node(d).type.name === "table") {
      tableDepth = d;
      break;
    }
  }
  if (tableDepth < 0) return;

  const tableNode = $from.node(tableDepth);
  const tableStart = $from.before(tableDepth);

  // Use position-based column finding
  const cellPos = $from.before(cellDepth);
  const rowPos = $from.before(cellDepth - 1);
  let colIndex = 0;
  let accum = rowPos + 1;
  const row = $from.node(cellDepth - 1);
  for (let i = 0; i < row.childCount; i++) {
    if (accum === cellPos) {
      colIndex = i;
      break;
    }
    accum += row.child(i).nodeSize;
  }

  // Separate header row(s) from body rows
  const headerRows: any[] = [];
  const bodyRows: any[] = [];

  tableNode.forEach((r: any, _offset: number, index: number) => {
    if (index === 0 && r.firstChild?.type.name === "tableHeader") {
      headerRows.push(r);
    } else {
      bodyRows.push(r);
    }
  });

  bodyRows.sort((a: any, b: any) => {
    const textA = getCellText(a, colIndex);
    const textB = getCellText(b, colIndex);
    const numA = parseFloat(textA);
    const numB = parseFloat(textB);
    if (!isNaN(numA) && !isNaN(numB)) {
      return ascending ? numA - numB : numB - numA;
    }
    const cmp = textA.localeCompare(textB, undefined, { sensitivity: "base" });
    return ascending ? cmp : -cmp;
  });

  const allRows = [...headerRows, ...bodyRows];
  const { tr } = editor.state;
  const tableEnd = tableStart + tableNode.nodeSize;

  const schema = editor.state.schema;
  const newTable = schema.nodes.table.create(tableNode.attrs, allRows);

  tr.replaceWith(tableStart, tableEnd, newTable);
  editor.view.dispatch(tr);
}

export function moveSelectedTableRow(
  editor: Editor,
  direction: "up" | "down",
): boolean {
  const location = getSelectedTableRange(editor);
  if (!location) {
    return false;
  }

  if (
    (direction === "up" && location.rowStart === 0) ||
    (direction === "down" && location.rowEnd === location.rowCount - 1)
  ) {
    return false;
  }

  const sourceIndex =
    direction === "up" ? location.rowStart - 1 : location.rowEnd + 1;
  const targetIndex = direction === "up" ? location.rowEnd : location.rowStart;
  const moved = moveTableRow({
    from: sourceIndex,
    to: targetIndex,
    select: false,
  })(editor.state, editor.view.dispatch, editor.view);
  if (!moved) return false;

  const movedStart =
    direction === "up" ? location.rowStart - 1 : location.rowStart + 1;
  const movedEnd =
    direction === "up" ? location.rowEnd - 1 : location.rowEnd + 1;
  selectMovedRows(editor, location.tablePos, movedStart, movedEnd);
  return true;
}

export function moveSelectedTableColumn(
  editor: Editor,
  direction: "left" | "right",
): boolean {
  const location = getSelectedTableRange(editor);
  if (!location) {
    return false;
  }

  if (
    (direction === "left" && location.columnStart === 0) ||
    (direction === "right" && location.columnEnd === location.columnCount - 1)
  ) {
    return false;
  }

  const sourceIndex =
    direction === "left" ? location.columnStart - 1 : location.columnEnd + 1;
  const targetIndex =
    direction === "left" ? location.columnEnd : location.columnStart;
  const moved = moveTableColumn({
    from: sourceIndex,
    to: targetIndex,
    select: false,
  })(editor.state, editor.view.dispatch, editor.view);
  if (!moved) return false;

  const movedStart =
    direction === "left" ? location.columnStart - 1 : location.columnStart + 1;
  const movedEnd =
    direction === "left" ? location.columnEnd - 1 : location.columnEnd + 1;
  selectMovedColumns(editor, location.tablePos, movedStart, movedEnd);
  return true;
}
