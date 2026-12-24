/** @jest-environment jsdom */

/**
 * Regression test: LinkedContentNode must not break bullet list round-trips.
 *
 * Bug: when LinkedContentNode (priority:210, markdownTokenName:"code") is
 * registered alongside Mermaid, bullet lists in documents that
 * also contain fenced blocks (spreadsheet, drawing, etc.) go missing on save.
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { ListKit, TaskList, BulletList } from "@tiptap/extension-list";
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
import { tableCellAttributes } from "../../webview/extensions/tableCellAttributes";
import { LinkedContentExternalParser } from "../../webview/extensions/linkedContentExternalParser";
import { Mermaid } from "../../webview/extensions/mermaid";
import { OrderedListMarkdownFix } from "../../webview/extensions/orderedListMarkdownFix";
import { TaskItemClipboardFix } from "../../webview/extensions/taskItemClipboardFix";
import { CodeBlock } from "@tiptap/extension-code-block";
import Paragraph from "@tiptap/extension-paragraph";

// Side-effect imports to populate contentRendererRegistry (same as production)
import Image from "@tiptap/extension-image";
import Link from "@tiptap/extension-link";
import "../../webview/extensions/contentRenderers/spreadsheetRenderer";
import "../../webview/extensions/contentRenderers/excalidrawRenderer";
import "../../webview/extensions/contentRenderers/bpmnRenderer";
import "../../webview/extensions/contentRenderers/mermaidRenderer";
import "../../webview/extensions/contentRenderers/cliDiagramRenderer";

function createEditor(): Editor {
  const element = document.createElement("div");
  document.body.appendChild(element);

  return new Editor({
    element,
    extensions: [
      LinkedContentExternalParser,
      LinkedContentNode,
      LinkedContentTableNode,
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
      Mermaid,
      Image,
      Link,
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4, 5, 6] },
        paragraph: false,
        codeBlock: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        taskList: false,
        taskItem: false,
        listKeymap: false,
        link: false,
        undoRedo: { depth: 100 },
      } as any),
      Paragraph,
      CodeBlock.configure({ defaultLanguage: "plaintext" }),
      Markdown.configure({
        markedOptions: { gfm: true, breaks: true },
      }),
      BulletList.extend({
        addInputRules() {
          return [];
        },
      }),
      ListKit.configure({
        bulletList: false,
        orderedList: false,
        taskList: false,
        taskItem: false,
      }),
      TaskList.configure({ HTMLAttributes: { class: "task-list" } }),
      TaskItemClipboardFix.configure({ nested: true }),
      OrderedListMarkdownFix,
    ],
    editorProps: { attributes: { class: "markdown-editor" } },
  });
}

const BULLET_AND_FENCED = `# Test Document

- First bullet
- Second bullet
- Third bullet

\`\`\`spreadsheet
path: ./budget.csv
name: Budget
\`\`\`

- After spreadsheet bullet
- Another one

\`\`\`mermaid
graph TD
    A[Start] --> B[End]
\`\`\`

- After mermaid bullet
- Last one
`;

const NESTED_BULLETS = `# Lists

- Layer 1
  - Layer 2 (indented)
    - Layer 3 (deeply nested)
- Back to Layer 1

\`\`\`spreadsheet
path: ./sheet.csv
name: Sheet
\`\`\`

- Post-spreadsheet bullet
`;

describe("LinkedContentNode round-trip", () => {
  let editor: Editor;

  beforeAll(() => {
    (window as any).vscode = {
      postMessage: jest.fn(),
      getState: jest.fn(),
      setState: jest.fn(),
    };
  });

  afterEach(() => {
    editor?.destroy();
  });

  it("preserves bullet lists before and after spreadsheet blocks", () => {
    editor = createEditor();
    editor.commands.setContent(BULLET_AND_FENCED, { contentType: "markdown" });
    const out = editor.getMarkdown();

    expect(out).toContain("- First bullet");
    expect(out).toContain("- Second bullet");
    expect(out).toContain("- Third bullet");
    expect(out).toContain("- After spreadsheet bullet");
    expect(out).toContain("- After mermaid bullet");
    expect(out).toContain("- Last one");
  });

  it("preserves the spreadsheet fenced block", () => {
    editor = createEditor();
    editor.commands.setContent(BULLET_AND_FENCED, { contentType: "markdown" });
    const out = editor.getMarkdown();

    expect(out).toContain("```spreadsheet");
    expect(out).toContain("path: ./budget.csv");
  });

  it("preserves the mermaid fenced block", () => {
    editor = createEditor();
    editor.commands.setContent(BULLET_AND_FENCED, { contentType: "markdown" });
    const out = editor.getMarkdown();

    expect(out).toContain("```mermaid");
    expect(out).toContain("graph TD");
  });

  it("turns image-style diagram links into blocks and keeps [text](file) a plain link", () => {
    editor = createEditor();
    editor.commands.setContent(
      "# Diagrams\n\n![Publish flow](media/publish.mmd)\n\n![Topology](media/network.d2)\n\n![Order in](media/order.bpmn)\n\n[Order link](media/order.bpmn)\n",
      { contentType: "markdown" },
    );
    const out = editor.getMarkdown();
    expect(out).toContain("![Publish flow](media/publish.mmd)");
    expect(out).toContain("![Topology](media/network.d2)");
    expect(out).toContain("![Order in](media/order.bpmn)");
    expect(out).toContain("[Order link](media/order.bpmn)");
    const linked: Array<Record<string, unknown>> = [];
    const images: string[] = [];
    editor.state.doc.descendants((node) => {
      if (node.type.name === "linkedContent")
        linked.push(node.attrs as Record<string, unknown>);
      if (node.type.name === "image") images.push(node.type.name);
    });
    expect(images).toEqual([]);
    expect(linked.map((attrs) => [attrs.format, attrs.linkStyle])).toEqual([
      ["mermaid", "image"],
      ["d2", "image"],
      ["bpmn", "image"],
    ]);
  });

  it("preserves nested bullet lists around spreadsheet blocks", () => {
    editor = createEditor();
    editor.commands.setContent(NESTED_BULLETS, { contentType: "markdown" });
    const out = editor.getMarkdown();

    expect(out).toContain("- Layer 1");
    expect(out).toContain("- Layer 2");
    expect(out).toContain("- Layer 3");
    expect(out).toContain("- Back to Layer 1");
    expect(out).toContain("- Post-spreadsheet bullet");
  });
});
