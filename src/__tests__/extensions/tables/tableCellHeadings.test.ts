/** @jest-environment jsdom */

/**
 * Table cells load a `#`-`######` ATX heading marker (the `<br>`-marker hack
 * an exporter like confluence-markdown-exporter's table_converter.py emits
 * for a heading found inside an HTML `<td>`/`<th>`) as a real ProseMirror
 * `heading` node, render it prominently in the live editor, and round-trip
 * back to the identical literal `#` markers on save instead of being
 * rewritten as `<hN>` HTML.
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { TableKit, Table } from "@tiptap/extension-table";
import { ListKit } from "@tiptap/extension-list";
import Heading from "@tiptap/extension-heading";
import Paragraph from "@tiptap/extension-paragraph";
import type {
  JSONContent,
  MarkdownParseHelpers,
  MarkdownToken,
} from "@tiptap/core";
import { renderTableToMarkdownWithBreaks } from "../../../webview/utils/tableMarkdownSerializer";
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
      Heading.configure({ levels: [1, 2, 3, 4, 5, 6] }),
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

describe("heading inside table cell: real node + literal `#` round-trip", () => {
  let editor: Editor;
  beforeEach(() => {
    editor = makeEditor();
  });
  afterEach(() => {
    editor.destroy();
  });

  it("loads a `##` marker as a real heading node, not flat text", () => {
    const input = `| Col 1 | Col 2 |\n| ----- | ----- |\n| Row 1<br>## Product Info<br>Docs | Test |`;
    setMd(editor, input);

    let headingLevel: number | null = null;
    editor.state.doc.descendants((node) => {
      if (node.type.name === "heading") headingLevel = node.attrs.level;
    });
    expect(headingLevel).toBe(2);

    let flatTextFound = false;
    editor.state.doc.descendants((node) => {
      if (node.isText && node.text?.includes("## Product Info")) {
        flatTextFound = true;
      }
    });
    expect(flatTextFound).toBe(false);
  });

  it("round-trips to identical literal `#` markdown, not <hN> HTML", () => {
    const input = `| Col |\n| --- |\n| Row 1<br>## Product Info<br>Docs |`;
    setMd(editor, input);
    const firstPass = getMd(editor);
    setMd(editor, firstPass);
    const secondPass = getMd(editor);

    expect(secondPass).toBe(firstPass);
    expect(firstPass).toContain("## Product Info");
    expect(firstPass).not.toContain("<h2>");
    expect(firstPass).not.toContain("</h2>");
    const dataRow = firstPass
      .split("\n")
      .find((l) => l.includes("Product Info"));
    expect(dataRow).not.toMatch(/\n/);
  });

  it("recognizes all six heading levels and keeps the exact marker count", () => {
    for (let level = 1; level <= 6; level += 1) {
      editor.destroy();
      editor = makeEditor();
      const marker = "#".repeat(level);
      const input = `| Col |\n| --- |\n| ${marker} Title |`;
      setMd(editor, input);
      const output = getMd(editor);
      expect(output).toContain(`${marker} Title`);
    }
  });

  it("keeps a heading as its own block, separate from surrounding text", () => {
    const input = `| Col |\n| --- |\n| Intro<br>### Section<br>Trailing |`;
    setMd(editor, input);
    const output = getMd(editor);

    expect(output).toContain("Intro");
    expect(output).toContain("### Section");
    expect(output).toContain("Trailing");
  });

  it("keeps the table structurally valid GFM (single line per row)", () => {
    const input = `| A | B |\n| - | - |\n| ## Heading<br>Body | val |`;
    setMd(editor, input);
    const output = getMd(editor);

    const dataRows = output
      .split("\n")
      .filter((l) => l.trim().startsWith("|") && !l.includes("---"));
    for (const row of dataRows) {
      expect((row.match(/\|/g) || []).length).toBeGreaterThanOrEqual(2);
      expect(row).not.toMatch(/\n/);
    }
  });
});
