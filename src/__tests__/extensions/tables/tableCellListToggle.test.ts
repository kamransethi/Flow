/** @jest-environment jsdom */

/**
 * When multiple table rows are selected as a CellSelection (e.g. dragging
 * across the row-selector gutter), clicking the bullet/numbered list toolbar
 * button must convert every selected cell's content into a list — not just
 * the anchor cell. ProseMirror's built-in toggleBulletList/toggleOrderedList
 * only look at selection.$from/$to (a single range), so with a CellSelection
 * spanning many rows only one cell ever changes.
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import { toggleListAcrossCellSelection } from "../../../webview/utils/tableCellListToggle";

describe("toggleListAcrossCellSelection", () => {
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
            <tr><th>Col A</th></tr>
            <tr><td>Row 1</td></tr>
            <tr><td>Row 2</td></tr>
            <tr><td>Row 3</td></tr>
          </tbody>
        </table>
      `,
    });
    return editor;
  }

  function getDataCellPositions(instance: Editor): number[] {
    const positions: number[] = [];
    instance.state.doc.descendants((node, pos) => {
      if (node.type.name === "tableCell") positions.push(pos);
    });
    return positions;
  }

  function bulletListCountInDataCells(instance: Editor): number {
    let count = 0;
    instance.state.doc.descendants((node) => {
      if (node.type.name === "tableCell") {
        if (node.firstChild?.type.name === "bulletList") count++;
      }
    });
    return count;
  }

  it("wraps every selected row's cell content into a bullet list, not just one", () => {
    const instance = createTableEditor();
    const cellPositions = getDataCellPositions(instance);
    expect(cellPositions).toHaveLength(3);

    instance.commands.setCellSelection({
      anchorCell: cellPositions[0],
      headCell: cellPositions[2],
    });

    const applied = toggleListAcrossCellSelection(instance, "bulletList");

    expect(applied).toBe(true);
    expect(bulletListCountInDataCells(instance)).toBe(3);
  });

  it("returns false when the selection is not a CellSelection", () => {
    const instance = createTableEditor();
    instance.commands.focus("start");

    const applied = toggleListAcrossCellSelection(instance, "bulletList");

    expect(applied).toBe(false);
  });

  it("toggles back off when every selected cell is already that list type", () => {
    const instance = createTableEditor();
    const cellPositions = getDataCellPositions(instance);

    instance.commands.setCellSelection({
      anchorCell: cellPositions[0],
      headCell: cellPositions[2],
    });
    toggleListAcrossCellSelection(instance, "bulletList");

    // Re-select the same rows after the doc changed size and toggle again.
    const newCellPositions = getDataCellPositions(instance);
    instance.commands.setCellSelection({
      anchorCell: newCellPositions[0],
      headCell: newCellPositions[2],
    });
    const applied = toggleListAcrossCellSelection(instance, "bulletList");

    expect(applied).toBe(true);
    expect(bulletListCountInDataCells(instance)).toBe(0);
  });
});
