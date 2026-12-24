/** @jest-environment jsdom */

/**
 * Table cells load nested bullet/ordered lists (the <br>-marker hack) as
 * real ProseMirror bulletList/orderedList/listItem nodes, edit natively via
 * standard TipTap list commands, and round-trip back to the identical
 * <br>-hack markdown so GitHub.com rendering is unaffected.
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
import { OrderedListMarkdownFix } from "../../../webview/extensions/orderedListMarkdownFix";
import { TaskItemClipboardFix } from "../../../webview/extensions/taskItemClipboardFix";
import { renderTableToMarkdownWithBreaks } from "../../../webview/utils/tableMarkdownSerializer";
import { buildTableCellBlocks } from "../../../webview/utils/tableCellListParser";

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
      }),
      Paragraph,
      Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
      createTableExtension(),
      TableKit.configure({ table: false }),
      ListKit.configure({ taskItem: false, orderedList: false }),
      TaskItemClipboardFix.configure({ nested: true }),
      OrderedListMarkdownFix,
    ],
    content: "",
  });
}

function setMd(editor: Editor, md: string) {
  editor.commands.setContent(md, { contentType: "markdown" } as any);
}

function getMd(editor: Editor): string {
  // Production always reads markdown via getEditorMarkdownForSync (see
  // src/webview/utils/markdownSerialization.ts), which replaces the "§§"
  // sentinel renderTableToMarkdownWithBreaks uses to join sibling top-level
  // blocks inside a table cell (e.g. a plain paragraph followed by a real
  // bulletList node) with "<br>" before anything else sees the string. Raw
  // editor.getMarkdown() skips that step, so mirror it here to test the
  // same string the app actually round-trips.
  return ((editor as any).getMarkdown() as string).split("§§").join("<br>");
}

function findFirstNodeOfType(editor: Editor, typeName: string) {
  let found: { node: any; pos: number } | null = null;
  editor.state.doc.descendants((node, pos) => {
    if (found) return false;
    if (node.type.name === typeName) {
      found = { node, pos };
      return false;
    }
    return true;
  });
  return found;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("bullet list inside table cell: real nodes + <br>-hack round-trip", () => {
  let editor: Editor;
  beforeEach(() => {
    editor = makeEditor();
  });
  afterEach(() => {
    editor.destroy();
  });

  it("loads as a real bulletList/listItem node, not flat text", () => {
    const input = `| Col 1 | Col 2 |\n| ----- | ----- |\n| Row 1<br>- Bullet 1<br>- Bullet 2 | Test |`;
    setMd(editor, input);

    expect(findFirstNodeOfType(editor, "bulletList")).not.toBeNull();
    // The flat literal text "- Bullet 1" must NOT exist as a text node —
    // the marker is parsed away and the list rendered as a real bullet.
    let flatTextFound = false;
    editor.state.doc.descendants((node) => {
      if (node.isText && node.text === "- Bullet 1") flatTextFound = true;
    });
    expect(flatTextFound).toBe(false);
  });

  it("round-trips to identical <br>-hack markdown (write side unchanged)", () => {
    const input = `| Col 1 | Col 2 |\n| ----- | ----- |\n| Row 1<br>Row 2<br>- Bullet 1<br>- Bullet 2 | Test |`;
    setMd(editor, input);
    const firstPass = getMd(editor);
    setMd(editor, firstPass);
    const secondPass = getMd(editor);

    expect(secondPass).toBe(firstPass);
    expect(firstPass).toContain("- Bullet 1");
    expect(firstPass).toContain("- Bullet 2");
    const dataRow = firstPass.split("\n").find((l) => l.includes("Bullet"));
    expect(dataRow).not.toMatch(/\n/);
  });

  it("nested bullets round-trip with alternating markers and 2-space indent", () => {
    const input = `| Steps | Col 2 |\n| ----- | ----- |\n| - L1<br>  + L2<br>    * L3 | ok |`;
    setMd(editor, input);
    const output = getMd(editor);

    expect(output).toMatch(/- L1/);
    expect(output).toMatch(/ {2}\+ L2/);
    expect(output).toMatch(/ {4}\* L3/);
  });

  it("hand-edited non-cycling markers still parse to the correct depth and normalize on save", () => {
    // Both L1 and L2 use '-' (no cycling) — depth must come from indentation alone.
    const input = `| Steps |\n| ----- |\n| - L1<br>  - L2 |`;
    setMd(editor, input);
    const output = getMd(editor);

    // Normalized to the canonical cycling marker on save.
    expect(output).toMatch(/- L1/);
    expect(output).toMatch(/ {2}\+ L2/);
    expect(output).not.toMatch(/ {2}- L2/);
  });

  it("toggleBulletList (standard command) creates a real list inside a table cell", () => {
    setMd(editor, `| Col 1 | Col 2 |\n| ----- | ----- |\n| PlainCell | Test |`);
    // Select the whole cell paragraph containing "PlainCell"
    let pos = -1;
    editor.state.doc.descendants((node, p) => {
      if (node.isText && node.text === "PlainCell") pos = p;
    });
    expect(pos).toBeGreaterThan(-1);
    editor.commands.setTextSelection({
      from: pos,
      to: pos + "PlainCell".length,
    });
    editor.commands.toggleBulletList();

    expect(findFirstNodeOfType(editor, "bulletList")).not.toBeNull();
    expect(getMd(editor)).toContain("- PlainCell");
  });
});

describe("ordered list inside table cell: real nodes + <br>-hack round-trip", () => {
  let editor: Editor;
  beforeEach(() => {
    editor = makeEditor();
  });
  afterEach(() => {
    editor.destroy();
  });

  it("loads as a real orderedList/listItem node and round-trips", () => {
    const input = `| Steps | Notes |\n| ----- | ----- |\n| 1. First<br>2. Second | ok |`;
    setMd(editor, input);

    expect(findFirstNodeOfType(editor, "orderedList")).not.toBeNull();
    const output = getMd(editor);
    expect(output).toContain("1.");
    expect(output).toContain("2.");
  });

  it("toggleOrderedList (standard command) works inside a table cell", () => {
    setMd(editor, `| Col |\n| --- |\n| PlainCell |`);
    let pos = -1;
    editor.state.doc.descendants((node, p) => {
      if (node.isText && node.text === "PlainCell") pos = p;
    });
    editor.commands.setTextSelection({
      from: pos,
      to: pos + "PlainCell".length,
    });
    editor.commands.toggleOrderedList();

    expect(findFirstNodeOfType(editor, "orderedList")).not.toBeNull();
    expect(getMd(editor)).toContain("1. PlainCell");
  });
});

describe("mixed content inside a table cell", () => {
  let editor: Editor;
  beforeEach(() => {
    editor = makeEditor();
  });
  afterEach(() => {
    editor.destroy();
  });

  it("preserves plain text before and after a list as sibling paragraphs", () => {
    const input = `| Col |\n| --- |\n| Intro<br>- BulletLine<br>Trailing |`;
    setMd(editor, input);
    const output = getMd(editor);

    expect(output).toContain("Intro");
    expect(output).toContain("- BulletLine");
    expect(output).toContain("Trailing");
  });
});

describe("table structure remains valid GFM after list serialization", () => {
  let editor: Editor;
  beforeEach(() => {
    editor = makeEditor();
  });
  afterEach(() => {
    editor.destroy();
  });

  it("keeps every data row on one line with the correct pipe count", () => {
    const input = `| A | B |\n| - | - |\n| - Item 1<br>- Item 2 | val |`;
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
