/** @jest-environment jsdom */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { TableKit, Table } from "@tiptap/extension-table";
import { ListKit } from "@tiptap/extension-list";
import Paragraph from "@tiptap/extension-paragraph";
import { OrderedListMarkdownFix } from "../../../webview/extensions/orderedListMarkdownFix";
import { renderTableToMarkdownWithBreaks } from "../../../webview/utils/tableMarkdownSerializer";
import { buildTableCellBlocks } from "../../../webview/utils/tableCellListParser";
import type {
  JSONContent,
  MarkdownParseHelpers,
  MarkdownToken,
} from "@tiptap/core";

type TableCellToken = { tokens: unknown[]; align?: string | null };
type TableMarkdownToken = MarkdownToken & {
  align?: (string | null)[];
  header?: TableCellToken[];
  rows?: TableCellToken[][];
};

function normalizeAlign(value: unknown): "left" | "right" | "center" | null {
  return value === "left" || value === "right" || value === "center"
    ? value
    : null;
}

function createTableExtension() {
  return Table.extend({
    renderMarkdown(node: any, h: any) {
      return renderTableToMarkdownWithBreaks(node, h);
    },
    parseMarkdown(token: MarkdownToken, h: MarkdownParseHelpers) {
      const tableToken = token as TableMarkdownToken;
      const rows: JSONContent[] = [];
      const alignments = Array.isArray(tableToken.align)
        ? tableToken.align
        : [];

      if (tableToken.header) {
        const headerCells: JSONContent[] = [];
        tableToken.header.forEach((cell, index) => {
          const align = normalizeAlign(alignments[index] ?? cell.align);
          headerCells.push(
            h.createNode(
              "tableHeader",
              align ? { align } : undefined,
              buildTableCellBlocks(h.parseInline(cell.tokens as any)),
            ),
          );
        });
        rows.push(h.createNode("tableRow", undefined, headerCells));
      }

      if (tableToken.rows) {
        tableToken.rows.forEach((row) => {
          const bodyCells: JSONContent[] = [];
          row.forEach((cell, index) => {
            const align = normalizeAlign(alignments[index] ?? cell.align);
            bodyCells.push(
              h.createNode(
                "tableCell",
                align ? { align } : undefined,
                buildTableCellBlocks(h.parseInline(cell.tokens as any)),
              ),
            );
          });
          rows.push(h.createNode("tableRow", undefined, bodyCells));
        });
      }

      return h.createNode("table", undefined, rows);
    },
  }).configure({ resizable: false });
}

function makeEditor(): Editor {
  const el = document.createElement("div");
  document.body.appendChild(el);
  return new Editor({
    element: el,
    extensions: [
      StarterKit.configure({
        paragraph: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        listKeymap: false,
        link: false,
      }),
      Paragraph,
      Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
      createTableExtension(),
      TableKit.configure({ table: false }),
      ListKit.configure({
        taskItem: false,
        taskList: false,
        orderedList: false,
      }),
      OrderedListMarkdownFix,
    ],
    content: "",
  });
}

function setMd(editor: Editor, md: string) {
  editor.commands.setContent(md, { contentType: "markdown" } as any);
}

function getMd(editor: Editor): string {
  return (editor as any).getMarkdown();
}

describe("Table.parseMarkdown produces real list nodes in table cells", () => {
  let editor: Editor;
  afterEach(() => editor.destroy());

  it("loads a nested bullet cell as real bulletList/listItem nodes", () => {
    editor = makeEditor();
    setMd(
      editor,
      `| Steps | Col 2 |\n| ----- | ----- |\n| - L1<br>  + L2<br>    * L3 | ok |`,
    );

    let foundBulletList = false;
    editor.state.doc.descendants((node) => {
      if (node.type.name === "bulletList") {
        foundBulletList = true;
      }
      return true;
    });
    expect(foundBulletList).toBe(true);

    // Round-trips to the identical hack text (write side is unchanged)
    const output = getMd(editor);
    expect(output).toMatch(/- L1/);
    expect(output).toMatch(/ {2}\+ L2/);
    expect(output).toMatch(/ {4}\* L3/);
  });

  it("loads an ordered list cell as a real orderedList node", () => {
    editor = makeEditor();
    setMd(editor, `| Steps |\n| ----- |\n| 1. First<br>2. Second |`);

    let foundOrderedList = false;
    editor.state.doc.descendants((node) => {
      if (node.type.name === "orderedList") foundOrderedList = true;
      return true;
    });
    expect(foundOrderedList).toBe(true);
    expect(getMd(editor)).toContain("1.");
  });
});
