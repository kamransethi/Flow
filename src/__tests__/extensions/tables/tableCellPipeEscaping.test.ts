/** @jest-environment jsdom */

/**
 * Regression test: a literal `|` inside a table cell must be escaped as `\|`
 * on save. Before this fix, `renderCellContent` (tableMarkdownSerializer.ts)
 * emitted the raw `|` character, which is indistinguishable from a GFM
 * pipe-table cell boundary. Verified against `marked` (this project's
 * markdown parser): an unescaped `|` in a cell — even inside inline code —
 * causes the block-level table tokenizer to fail to recognize the table at
 * all (it falls back to a plain paragraph), silently corrupting the
 * document on every save/reload. `\|` round-trips correctly because
 * marked's `splitCells` unescapes it back to a literal `|` text token.
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { TableKit, Table } from "@tiptap/extension-table";
import { ListKit } from "@tiptap/extension-list";
import Paragraph from "@tiptap/extension-paragraph";
import type {
  JSONContent,
  MarkdownParseHelpers,
  MarkdownToken,
} from "@tiptap/core";
import {
  renderTableToMarkdownWithBreaks,
  escapeTablePipes,
} from "../../../webview/utils/tableMarkdownSerializer";
import { buildTableCellBlocks } from "../../../webview/utils/tableCellListParser";
import { TaskItemClipboardFix } from "../../../webview/extensions/taskItemClipboardFix";

// ---------------------------------------------------------------------------
// Helpers — mirrors the production Table.extend in editorExtensions.ts
// ---------------------------------------------------------------------------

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
        heading: false,
      }),
      Paragraph,
      Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
      createTableExtension(),
      TableKit.configure({ table: false }),
      ListKit.configure({ taskItem: false, orderedList: false }),
      TaskItemClipboardFix.configure({ nested: true }),
    ],
    content: "",
  });
}

function setMd(editor: Editor, md: string) {
  editor.commands.setContent(md, { contentType: "markdown" } as any);
}

function getMd(editor: Editor): string {
  // Mirrors getEditorMarkdownForSync (markdownSerialization.ts): the "§§"
  // sentinel joining sibling top-level blocks in a cell becomes "<br>"
  // before anything else sees the string.
  return ((editor as any).getMarkdown() as string).split("§§").join("<br>");
}

describe("escapeTablePipes", () => {
  it("escapes every literal pipe character", () => {
    expect(escapeTablePipes("a|b|c")).toBe("a\\|b\\|c");
  });

  it("leaves text without pipes unchanged", () => {
    expect(escapeTablePipes("plain text")).toBe("plain text");
  });

  it("handles an empty string", () => {
    expect(escapeTablePipes("")).toBe("");
  });
});

describe("table cell containing a literal `|`: escape on save, round-trip on load", () => {
  let editor: Editor;
  beforeEach(() => {
    editor = makeEditor();
  });
  afterEach(() => {
    editor.destroy();
  });

  it("escapes a literal `|` in plain cell text on save", () => {
    setMd(editor, "| Col |\n| --- |\n| a\\|b |");
    const output = getMd(editor);

    const dataRow = output.split("\n").find((l) => l.includes("a"));
    expect(dataRow).toContain("a\\|b");
  });

  it("round-trips a cell containing `|` back to the identical literal text", () => {
    // Regression: before the fix, this cell's `|` was emitted unescaped on
    // save, which marked's table tokenizer cannot distinguish from a cell
    // boundary — the table silently stopped being recognized as a table on
    // the next load. Build the cell via ProseMirror JSON directly (not by
    // parsing markdown) so the starting text is unambiguously `a|b` in a
    // single cell, regardless of how raw unescaped `|` markdown would be
    // (ambiguously) tokenized.
    editor.commands.setContent({
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableHeader",
                  content: [
                    {
                      type: "paragraph",
                      content: [{ type: "text", text: "Command" }],
                    },
                  ],
                },
                {
                  type: "tableHeader",
                  content: [
                    {
                      type: "paragraph",
                      content: [{ type: "text", text: "Description" }],
                    },
                  ],
                },
              ],
            },
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    {
                      type: "paragraph",
                      content: [{ type: "text", text: "a|b" }],
                    },
                  ],
                },
                {
                  type: "tableCell",
                  content: [
                    {
                      type: "paragraph",
                      content: [{ type: "text", text: "c" }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    const cellTexts: string[] = [];
    editor.state.doc.descendants((node) => {
      if (node.isText) cellTexts.push(node.text ?? "");
    });
    expect(cellTexts).toContain("a|b");

    const firstPass = getMd(editor);
    setMd(editor, firstPass);
    const secondPass = getMd(editor);

    expect(secondPass).toBe(firstPass);

    // The table must still be recognized as a real table node (not a
    // paragraph of raw pipe-delimited text) after the round-trip.
    let sawTable = false;
    editor.state.doc.descendants((node) => {
      if (node.type.name === "table") sawTable = true;
    });
    expect(sawTable).toBe(true);

    const cellTextsAfter: string[] = [];
    editor.state.doc.descendants((node) => {
      if (node.isText) cellTextsAfter.push(node.text ?? "");
    });
    expect(cellTextsAfter).toContain("a|b");
  });

  it("escapes a `|` inside inline code within a cell", () => {
    // A raw `|` inside a code span breaks table-row detection entirely in
    // marked, even though pipes are otherwise allowed inside code spans in
    // ordinary (non-table) markdown — escaping must happen regardless of
    // marks.
    setMd(editor, "| Col |\n| --- |\n| `a|b` |");
    const output = getMd(editor);

    const dataRow = output.split("\n").find((l) => l.includes("a"));
    expect(dataRow).toContain("`a\\|b`");

    // And it must still round-trip to a real codespan containing the
    // literal, unescaped text.
    setMd(editor, output);
    let sawCode = false;
    editor.state.doc.descendants((node) => {
      if (node.isText && node.marks.some((m) => m.type.name === "code")) {
        sawCode = node.text === "a|b";
      }
    });
    expect(sawCode).toBe(true);
  });

  it("keeps the table structurally valid GFM (every data row has the same cell count)", () => {
    const input = "| A | B |\n| - | - |\n| x|y | z |\n| p | q|r |";
    setMd(editor, input);
    const output = getMd(editor);

    const dataRows = output
      .split("\n")
      .filter((l) => l.trim().startsWith("|") && !l.includes("---"));
    const pipeCounts = dataRows.map(
      (row) => (row.match(/(?<!\\)\|/g) || []).length,
    );
    expect(new Set(pipeCounts).size).toBe(1);
  });
});
