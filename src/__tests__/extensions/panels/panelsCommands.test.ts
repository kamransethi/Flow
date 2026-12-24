/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/** @jest-environment jsdom */
import { buildPanelsTestEditor } from "./testEditorHelper";

/**
 * `editor.getJSON()` is typed generically as `(NodeType | TextType)[]`
 * children, which doesn't expose `.content`/`.text` on the union without a
 * narrowing cast. Matches the loose-shape cast already used for the same
 * purpose in `panelsInsert.test.ts`.
 */
type LooseJsonNode = {
  type?: string;
  attrs?: Record<string, unknown>;
  text?: string;
  content?: LooseJsonNode[];
};

describe("panels commands", () => {
  it("insertPanelsTable inserts a table with displayMode panels and the given shape", () => {
    const editor = buildPanelsTestEditor(["panelsCommands"]);
    expect(editor.commands.insertPanelsTable(2, 3)).toBe(true);
    const json = editor.getJSON().content as LooseJsonNode[] | undefined;
    const table = json?.find((node) => node.type === "table");
    expect(table?.type).toBe("table");
    expect(table?.attrs?.displayMode).toBe("panels");
    expect(table?.content).toHaveLength(2); // 2 rows
    expect(table?.content?.[0].content).toHaveLength(3); // 3 cols
    editor.destroy();
  });

  it("convertTableToPanels flips displayMode on the enclosing table, touching nothing else", () => {
    const editor = buildPanelsTestEditor(["panelsCommands"]);
    editor.commands.insertTable({ rows: 2, cols: 2, withHeaderRow: true });
    const beforeJson = editor.getJSON().content as LooseJsonNode[] | undefined;
    const tableBefore = beforeJson?.find((node) => node.type === "table");
    editor.commands.setTextSelection(3);
    expect(editor.commands.convertTableToPanels()).toBe(true);
    const afterJson = editor.getJSON().content as LooseJsonNode[] | undefined;
    const tableAfter = afterJson?.find((node) => node.type === "table");
    expect(tableAfter?.attrs?.displayMode).toBe("panels");
    // Only the attribute changed — rows/cells/content are byte-identical.
    expect(tableAfter?.content).toEqual(tableBefore?.content);
    editor.destroy();
  });

  it("convertTableToPanels returns false outside a table, and when already panels", () => {
    const editor = buildPanelsTestEditor(["panelsCommands"]);
    editor.commands.setContent({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "x" }] }],
    });
    expect(editor.commands.convertTableToPanels()).toBe(false);

    editor.commands.insertPanelsTable(1, 2);
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    expect(editor.commands.convertTableToPanels()).toBe(false);
    editor.destroy();
  });

  it("convertPanelsToTable flips displayMode back, touching nothing else", () => {
    const editor = buildPanelsTestEditor(["panelsCommands"]);
    editor.commands.insertPanelsTable(1, 2);
    const beforeJson = editor.getJSON().content as LooseJsonNode[] | undefined;
    const tableBefore = beforeJson?.find((node) => node.type === "table");
    editor.commands.setTextSelection(3);
    expect(editor.commands.convertPanelsToTable()).toBe(true);
    const afterJson = editor.getJSON().content as LooseJsonNode[] | undefined;
    const tableAfter = afterJson?.find((node) => node.type === "table");
    expect(tableAfter?.attrs?.displayMode).toBe("table");
    expect(tableAfter?.content).toEqual(tableBefore?.content);
    editor.destroy();
  });

  it("convertPanelsToTable returns false outside a table, and when already a plain table", () => {
    const editor = buildPanelsTestEditor(["panelsCommands"]);
    editor.commands.setContent({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "x" }] }],
    });
    expect(editor.commands.convertPanelsToTable()).toBe(false);

    editor.commands.insertTable({ rows: 1, cols: 2, withHeaderRow: true });
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    expect(editor.commands.convertPanelsToTable()).toBe(false);
    editor.destroy();
  });

  it("round-trips through markdown: converting to panels wraps a ::: panels fence, converting back removes it", () => {
    const editor = buildPanelsTestEditor(["panelsCommands"]);
    editor.commands.insertTable({ rows: 1, cols: 2, withHeaderRow: true });
    editor.commands.setTextSelection(3);
    editor.commands.convertTableToPanels();
    expect(editor.getMarkdown()).toContain("::: panels");

    editor.commands.convertPanelsToTable();
    expect(editor.getMarkdown()).not.toContain("::: panels");
    editor.destroy();
  });
});
