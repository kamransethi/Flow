/** @jest-environment jsdom */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import {
  TableKit,
  Table,
  TableCell,
  TableHeader,
} from "@tiptap/extension-table";
import {
  LinkedContentNode,
  LinkedContentTableNode,
} from "../../webview/extensions/LinkedContentNode";
import "../../webview/extensions/contentRenderers/spreadsheetRenderer";
import { tableCellAttributes } from "../../webview/extensions/tableCellAttributes";

function makeEditor() {
  return new Editor({
    extensions: [
      StarterKit.configure({ undoRedo: false }),
      Table.configure({ resizable: false }),
      TableKit.configure({
        table: false,
        tableCell: false,
        tableHeader: false,
      }),
      TableCell.extend({
        content: "block+",
        addAttributes: tableCellAttributes,
      }),
      TableHeader.extend({
        content: "block+",
        addAttributes: tableCellAttributes,
      }),
      LinkedContentNode,
      LinkedContentTableNode,
    ],
    content: "<p></p>",
  });
}

// The spreadsheet block's `command` closure is private inside
// CommandRegistry.ts's makeBlockItems(). Exercise it the same way the
// slash-command menu does: build the editor with the real node schema and
// simulate selecting the "Spreadsheet" item is out of scope for a pure unit
// test (it depends on the Suggestion plugin's internal item list, which
// isn't exported). Instead, this test locks down the *insertion primitive*
// CommandRegistry.ts must call — inserting a linkedContentTable node with
// mode "external" and no filePath — by calling editor.commands directly
// with the same payload the updated command uses, proving the schema
// accepts it and produces no text content as a side effect.
describe("spreadsheet insertion produces an external-only node", () => {
  it("inserting with mode external and no filePath yields no text/table content yet", () => {
    const editor = makeEditor();
    editor.commands.insertContent({
      type: "linkedContentTable",
      attrs: {
        format: "spreadsheet",
        mode: "external",
        filePath: null,
        name: null,
      },
    });
    const json = editor.getJSON();
    const node = json.content?.find(
      (n: any) => n.type === "linkedContentTable",
    );
    expect(node?.attrs?.mode).toBe("external");
    expect(node?.content).toBeUndefined();
    editor.destroy();
  });
});
