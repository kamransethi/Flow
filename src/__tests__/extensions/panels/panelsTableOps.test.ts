/** @jest-environment jsdom */
import { buildPanelsTestEditor } from "./testEditorHelper";

describe("existing table commands work unchanged on panels-mode tables", () => {
  it("addRowAfter adds a row that inherits displayMode from the table", () => {
    const editor = buildPanelsTestEditor(["panelsCommands"]);
    editor.commands.insertPanelsTable(1, 2);
    editor.commands.setTextSelection(3);
    expect(editor.commands.addRowAfter()).toBe(true);
    const table = editor.getJSON().content?.[0];
    expect(table?.attrs?.displayMode).toBe("panels");
    expect(table?.content).toHaveLength(2);
    editor.destroy();
  });

  it("deleteColumn works on a panels-mode table", () => {
    const editor = buildPanelsTestEditor(["panelsCommands"]);
    editor.commands.insertPanelsTable(1, 3);
    editor.commands.setTextSelection(3);
    expect(editor.commands.deleteColumn()).toBe(true);
    const table = editor.getJSON().content?.[0];
    const row = table?.content?.[0];
    expect(row && "content" in row ? row.content : undefined).toHaveLength(2);
    editor.destroy();
  });
});
