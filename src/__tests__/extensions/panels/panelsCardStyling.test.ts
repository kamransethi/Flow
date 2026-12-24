/** @jest-environment jsdom */
import { buildPanelsTestEditor } from "./testEditorHelper";

describe("panels table card styling hook", () => {
  it("renders the data-display-mode attribute for CSS targeting", () => {
    const editor = buildPanelsTestEditor();
    editor.commands.insertTable({ rows: 1, cols: 2, withHeaderRow: false });
    editor.commands.updateAttributes("table", { displayMode: "panels" });
    const html = editor.getHTML();
    expect(html).toMatch(/<table[^>]*data-display-mode="panels"/);
    editor.destroy();
  });
});
