/** @jest-environment jsdom */

import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import { CellSelection, TableMap, selectedRect } from "@tiptap/pm/tables";
import {
  moveSelectedTableRow,
  moveSelectedTableColumn,
} from "../../../webview/utils/tableOperationActions";
import { prepareTableContextSelection } from "../../../webview/utils/tableContextSelection";
import { createTableContextMenu } from "../../../webview/features/tableContextMenu";
import {
  tableActions,
  tableColumnActions,
  tableRowActions,
} from "../../../webview/utils/tableMenuActions";

describe("tableOperationActions", () => {
  let editor: Editor;

  afterEach(() => {
    editor?.destroy();
  });

  function createTableEditor() {
    editor = new Editor({
      extensions: [StarterKit, TableKit],
      content: `
        <table>
          <tbody>
            <tr><td>Row0-Col0</td><td>Row0-Col1</td><td>Row0-Col2</td></tr>
            <tr><td>Row1-Col0</td><td>Row1-Col1</td><td>Row1-Col2</td></tr>
            <tr><td>Row2-Col0</td><td>Row2-Col1</td><td>Row2-Col2</td></tr>
          </tbody>
        </table>
      `,
    });
    return editor;
  }

  /** Returns cell text contents row by row */
  function getTableRows(instance: Editor): string[][] {
    const rows: string[][] = [];
    instance.state.doc.descendants((node): boolean | void => {
      if (node.type.name === "tableRow") {
        const cells: string[] = [];
        node.forEach((cell) => {
          cells.push(cell.textContent);
        });
        rows.push(cells);
        return false; // don't descend into cells
      }
    });
    return rows;
  }

  /** Move cursor into the cell at the given row/column (0-indexed) */
  function focusCell(instance: Editor, row: number, col: number): void {
    const positions: number[] = [];
    instance.state.doc.descendants((node, pos) => {
      if (node.type.name === "tableCell" || node.type.name === "tableHeader") {
        positions.push(pos + 2); // enter the cell's paragraph
      }
    });
    const index = row * 3 + col; // 3 columns in test table
    instance.commands.setTextSelection(positions[index]);
  }

  function selectCells(
    instance: Editor,
    anchorRow: number,
    anchorCol: number,
    headRow: number,
    headCol: number,
  ): void {
    let tablePos = -1;
    let tableNode = null;
    instance.state.doc.descendants((node, pos) => {
      if (node.type.name === "table") {
        tablePos = pos;
        tableNode = node;
        return false;
      }
      return true;
    });
    if (!tableNode || tablePos < 0) throw new Error("Test table not found");

    const map = TableMap.get(tableNode);
    const tableStart = tablePos + 1;
    const anchor = tableStart + map.map[anchorRow * map.width + anchorCol];
    const head = tableStart + map.map[headRow * map.width + headCol];
    instance.view.dispatch(
      instance.state.tr.setSelection(
        CellSelection.create(instance.state.doc, anchor, head),
      ),
    );
  }

  // ─── Move Row ──────────────────────────────────────────────────────────────

  it("moves row 1 up to row 0", () => {
    const instance = createTableEditor();
    focusCell(instance, 1, 0);

    const result = moveSelectedTableRow(instance, "up");

    expect(result).toBe(true);
    const rows = getTableRows(instance);
    expect(rows[0]).toEqual(["Row1-Col0", "Row1-Col1", "Row1-Col2"]);
    expect(rows[1]).toEqual(["Row0-Col0", "Row0-Col1", "Row0-Col2"]);
    expect(rows[2]).toEqual(["Row2-Col0", "Row2-Col1", "Row2-Col2"]);
  });

  it("moves row 1 down to row 2", () => {
    const instance = createTableEditor();
    focusCell(instance, 1, 0);

    const result = moveSelectedTableRow(instance, "down");

    expect(result).toBe(true);
    const rows = getTableRows(instance);
    expect(rows[0]).toEqual(["Row0-Col0", "Row0-Col1", "Row0-Col2"]);
    expect(rows[1]).toEqual(["Row2-Col0", "Row2-Col1", "Row2-Col2"]);
    expect(rows[2]).toEqual(["Row1-Col0", "Row1-Col1", "Row1-Col2"]);
  });

  it("returns false when moving the first row up", () => {
    const instance = createTableEditor();
    focusCell(instance, 0, 0);

    const result = moveSelectedTableRow(instance, "up");

    expect(result).toBe(false);
    // Table should be unchanged
    const rows = getTableRows(instance);
    expect(rows[0]).toEqual(["Row0-Col0", "Row0-Col1", "Row0-Col2"]);
  });

  it("returns false when moving the last row down", () => {
    const instance = createTableEditor();
    focusCell(instance, 2, 0);

    const result = moveSelectedTableRow(instance, "down");

    expect(result).toBe(false);
    const rows = getTableRows(instance);
    expect(rows[2]).toEqual(["Row2-Col0", "Row2-Col1", "Row2-Col2"]);
  });

  it("moves a selected row range up as one block", () => {
    const instance = createTableEditor();
    selectCells(instance, 1, 0, 2, 2);

    expect(moveSelectedTableRow(instance, "up")).toBe(true);
    expect(getTableRows(instance).map((row) => row[0])).toEqual([
      "Row1-Col0",
      "Row2-Col0",
      "Row0-Col0",
    ]);
    expect(selectedRect(instance.state)).toMatchObject({ top: 0, bottom: 2 });
  });

  // ─── Move Column ──────────────────────────────────────────────────────────

  it("moves column 1 left to column 0", () => {
    const instance = createTableEditor();
    focusCell(instance, 0, 1);

    const result = moveSelectedTableColumn(instance, "left");

    expect(result).toBe(true);
    const rows = getTableRows(instance);
    expect(rows[0]).toEqual(["Row0-Col1", "Row0-Col0", "Row0-Col2"]);
    expect(rows[1]).toEqual(["Row1-Col1", "Row1-Col0", "Row1-Col2"]);
  });

  it("moves column 1 right to column 2", () => {
    const instance = createTableEditor();
    focusCell(instance, 0, 1);

    const result = moveSelectedTableColumn(instance, "right");

    expect(result).toBe(true);
    const rows = getTableRows(instance);
    expect(rows[0]).toEqual(["Row0-Col0", "Row0-Col2", "Row0-Col1"]);
    expect(rows[1]).toEqual(["Row1-Col0", "Row1-Col2", "Row1-Col1"]);
  });

  it("returns false when moving the first column left", () => {
    const instance = createTableEditor();
    focusCell(instance, 0, 0);

    const result = moveSelectedTableColumn(instance, "left");

    expect(result).toBe(false);
    const rows = getTableRows(instance);
    expect(rows[0][0]).toBe("Row0-Col0");
  });

  it("returns false when moving the last column right", () => {
    const instance = createTableEditor();
    focusCell(instance, 0, 2);

    const result = moveSelectedTableColumn(instance, "right");

    expect(result).toBe(false);
    const rows = getTableRows(instance);
    expect(rows[0][2]).toBe("Row0-Col2");
  });

  it("moves a selected column range left as one block", () => {
    const instance = createTableEditor();
    selectCells(instance, 0, 1, 2, 2);

    expect(moveSelectedTableColumn(instance, "left")).toBe(true);
    expect(getTableRows(instance)[0]).toEqual([
      "Row0-Col1",
      "Row0-Col2",
      "Row0-Col0",
    ]);
    expect(selectedRect(instance.state)).toMatchObject({ left: 0, right: 2 });
  });

  it("inserts and deletes a column from shared table menu buttons", () => {
    const instance = createTableEditor();
    focusCell(instance, 1, 1);
    const menu = createTableContextMenu(instance);
    const strip = (label: string) =>
      document.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`);

    // Regression: the strip buttons must execute the table commands.
    menu.show(10, 10);
    strip("Insert column left")?.click();
    expect(getTableRows(instance)[0]).toHaveLength(4);

    focusCell(instance, 1, 1);
    menu.show(10, 10);
    strip("Delete column")?.click();
    expect(getTableRows(instance)[0]).toHaveLength(3);
    menu.destroy();
  });

  it("targets the table cell selected from a context-menu DOM position", () => {
    const instance = createTableEditor();
    const secondColumnCell = instance.view.dom.querySelectorAll("td")[1];
    const secondColumnCellPos = instance.view.posAtDOM(secondColumnCell, 0);
    instance.view.dispatch(
      instance.state.tr.setSelection(
        TextSelection.near(instance.state.doc.resolve(secondColumnCellPos)),
      ),
    );

    const menu = createTableContextMenu(instance);
    menu.show(10, 10);
    document
      .querySelector<HTMLButtonElement>('[aria-label="Insert column right"]')
      ?.click();

    expect(getTableRows(instance)[0]).toHaveLength(4);
    menu.destroy();
  });

  it("preserves a multi-cell selection when right-clicking inside it", () => {
    const instance = createTableEditor();
    selectCells(instance, 0, 0, 1, 1);
    const clickedCell =
      instance.view.dom.querySelectorAll<HTMLElement>("td")[4];

    // Regression: opening the context menu inside a selected range must not
    // collapse the CellSelection to the cell under the pointer.
    expect(prepareTableContextSelection(instance, clickedCell)).toBe(true);
    expect(instance.state.selection).toBeInstanceOf(CellSelection);
    expect(selectedRect(instance.state)).toMatchObject({
      top: 0,
      bottom: 2,
      left: 0,
      right: 2,
    });
  });

  it("retargets table actions when right-clicking outside the selected range", () => {
    const instance = createTableEditor();
    selectCells(instance, 0, 0, 1, 1);
    const clickedCell =
      instance.view.dom.querySelectorAll<HTMLElement>("td")[8];

    expect(prepareTableContextSelection(instance, clickedCell)).toBe(true);
    expect(instance.state.selection).toBeInstanceOf(TextSelection);
    expect(instance.commands.addColumnAfter()).toBe(true);
    expect(getTableRows(instance)[0]).toEqual([
      "Row0-Col0",
      "Row0-Col1",
      "Row0-Col2",
      "",
    ]);
  });

  it("deletes every selected column through the right-click menu", () => {
    const instance = createTableEditor();
    selectCells(instance, 0, 0, 2, 1);
    const clickedCell =
      instance.view.dom.querySelectorAll<HTMLElement>("td")[4];
    const menu = createTableContextMenu(instance);

    // Regression: the complete context-menu path must retain the two-column
    // CellSelection while focus moves to the menu, then delete both columns.
    prepareTableContextSelection(instance, clickedCell);
    menu.show(10, 10);
    // Delete column is in the icon strip since spec 138.
    document
      .querySelector<HTMLButtonElement>('[aria-label="Delete column"]')
      ?.click();

    expect(getTableRows(instance)).toEqual([
      ["Row0-Col2"],
      ["Row1-Col2"],
      ["Row2-Col2"],
    ]);
    menu.destroy();
  });

  it("exposes row, column and table actions with Delete last as danger", () => {
    const instance = createTableEditor();
    for (const actions of [
      tableRowActions(instance),
      tableColumnActions(instance),
      tableActions(instance),
    ]) {
      const labels = actions.map((a) => a.label);
      expect(labels[labels.length - 1]).toMatch(/^Delete /);
      expect(actions[actions.length - 1].danger).toBe(true);
      expect(actions.slice(0, -1).some((a) => a.danger)).toBe(false);
      for (const label of labels) expect(label).not.toMatch(/\.\.\./);
    }
    expect(tableRowActions(instance).map((a) => a.id)).toEqual([
      "row.insertAbove",
      "row.insertBelow",
      "row.moveUp",
      "row.moveDown",
      "row.delete",
    ]);
  });
});
