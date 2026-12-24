/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/** @jest-environment jsdom */
import { buildPanelsTestEditor } from "./testEditorHelper";

describe("displayMode reaches the real rendered DOM", () => {
  it(
    'sets data-display-mode="panels" on the rendered table wrapper in a ' +
      "live, resizable editor, matching the extensions/panels.css selector",
    () => {
      const element = document.createElement("div");
      document.body.appendChild(element);
      const editor = buildPanelsTestEditor(
        ["panelsCellDecorations", "panelsCommands"],
        { element },
      );
      editor.commands.insertPanelsTable(1, 2);

      // Both the table extension's own TableView and prosemirror-tables'
      // competing `columnResizing` View wrap the real <table> in an
      // un-modeled `.tableWrapper` div and treat THAT div as the node's
      // outer DOM — so a ProseMirror node decoration's attrs land on the
      // wrapper, not the nested <table> element itself. extensions/panels.css's
      // panels selectors are written against `.tableWrapper[data-display-
      // mode="panels"] table`/`th`/`td` to match this real structure.
      const wrapperEl = editor.view.dom.querySelector(".tableWrapper");
      expect(wrapperEl).not.toBeNull();
      expect(wrapperEl?.getAttribute("data-display-mode")).toBe("panels");

      // Confirm the actual CSS selector used in extensions/panels.css matches
      // this DOM shape, not just that some element somewhere has the
      // attribute.
      const matched = editor.view.dom.querySelector(
        '.tableWrapper[data-display-mode="panels"] table',
      );
      expect(matched).not.toBeNull();

      element.remove();
      editor.destroy();
    },
  );

  it("does not add the attribute to an ordinary table", () => {
    const element = document.createElement("div");
    document.body.appendChild(element);
    const editor = buildPanelsTestEditor(["panelsCellDecorations"], {
      element,
    });
    editor.commands.insertTable({ rows: 1, cols: 1, withHeaderRow: false });

    const wrapperEl = editor.view.dom.querySelector(".tableWrapper");
    expect(wrapperEl?.hasAttribute("data-display-mode")).toBe(false);

    element.remove();
    editor.destroy();
  });
});
