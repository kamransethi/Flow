/** @jest-environment jsdom */

/**
 * Spec 135 AC7 (command half): "Insert row above" in the header row inserts
 * the new row directly below the header, so the header stays the header.
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import {
  insertRowAbove,
  isSelectionInHeaderRow,
  tableRowActions,
} from "../../../webview/utils/tableMenuActions";

let editor: Editor;

afterEach(() => editor?.destroy());

function createEditor(): Editor {
  editor = new Editor({
    extensions: [StarterKit, TableKit],
    content: `
      <table><tbody>
        <tr><th>Name</th><th>Age</th></tr>
        <tr><td>Bob</td><td>3</td></tr>
      </tbody></table>
    `,
  });
  return editor;
}

function caretInCell(text: string): void {
  let pos = -1;
  editor.state.doc.descendants((node, at) => {
    if (pos < 0 && node.isText && node.text === text) pos = at;
  });
  editor.commands.setTextSelection(pos + 1);
}

function rows(): Array<{ header: boolean; cells: string[] }> {
  const out: Array<{ header: boolean; cells: string[] }> = [];
  editor.state.doc.descendants((node) => {
    if (node.type.name !== "tableRow") return true;
    const cells: string[] = [];
    let header = true;
    node.forEach((cell) => {
      cells.push(cell.textContent);
      if (cell.type.name !== "tableHeader") header = false;
    });
    out.push({ header, cells });
    return false;
  });
  return out;
}

describe("insert row above the header row", () => {
  it("detects the header row", () => {
    createEditor();
    caretInCell("Name");
    expect(isSelectionInHeaderRow(editor)).toBe(true);
    caretInCell("Bob");
    expect(isSelectionInHeaderRow(editor)).toBe(false);
  });

  it("inserts below the header when the caret is in the header", () => {
    createEditor();
    caretInCell("Name");
    expect(insertRowAbove(editor)).toBe(true);
    expect(rows()).toEqual([
      { header: true, cells: ["Name", "Age"] },
      { header: false, cells: ["", ""] },
      { header: false, cells: ["Bob", "3"] },
    ]);
  });

  it("still inserts above a body row", () => {
    createEditor();
    caretInCell("Bob");
    expect(insertRowAbove(editor)).toBe(true);
    expect(rows().map((r) => r.cells)).toEqual([
      ["Name", "Age"],
      ["", ""],
      ["Bob", "3"],
    ]);
    expect(rows()[0].header).toBe(true);
  });

  it("is what the row menu's Insert row above runs", () => {
    createEditor();
    caretInCell("Name");
    const action = tableRowActions(editor).find(
      (a) => a.id === "row.insertAbove",
    );
    action?.run();
    expect(rows()[0]).toEqual({ header: true, cells: ["Name", "Age"] });
    expect(rows()).toHaveLength(3);
  });
});
