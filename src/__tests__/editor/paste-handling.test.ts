/** @jest-environment jsdom */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from "@tiptap/extension-table";
import {
  hasOnlyImageContent,
  processPasteContent,
} from "../../webview/utils/pasteHandler";

// ---------------------------------------------------------------------------
// Helper: build a minimal DataTransfer-like object for unit tests
// ---------------------------------------------------------------------------
function makeClipboard(
  items: Array<{ type: string; asString?: string }>,
  data: Record<string, string> = {},
): DataTransfer {
  return {
    items: items as unknown as DataTransferItemList,
    getData: (type: string) => data[type] ?? "",
  } as unknown as DataTransfer;
}

describe("US5: Paste Handling & Nested Tables", () => {
  let editor: Editor;

  beforeEach(() => {
    // Reset global vscode mock
    (global as any).window = {
      vscode: {
        postMessage: jest.fn(),
      },
    };

    const TestTableCell = TableCell.extend({
      content: "block+",
    });

    editor = new Editor({
      extensions: [
        StarterKit,
        Table.extend({
          parseHTML() {
            return [
              {
                tag: "table",
                contentElement(node: HTMLElement) {
                  node
                    .querySelectorAll(":scope > colgroup")
                    .forEach((el) => el.remove());
                  const sections = node.querySelectorAll(
                    ":scope > thead, :scope > tbody, :scope > tfoot",
                  );
                  for (const section of Array.from(sections)) {
                    while (section.firstChild) {
                      node.insertBefore(section.firstChild, section);
                    }
                    section.remove();
                  }
                  return node;
                },
              },
            ];
          },
        }),
        TableRow,
        TableHeader,
        TestTableCell,
      ],
      content: "",
    });
  });

  afterEach(() => {
    if (editor) {
      editor.destroy();
    }
  });

  it("strips tbody via parseHTML rule when pasting HTML table", () => {
    editor.commands.setContent(`
      <table>
        <tbody>
          <tr>
            <td><p>Cell</p></td>
          </tr>
        </tbody>
      </table>
    `);

    // The custom parseHTML rule strips section elements (thead/tbody/tfoot) from
    // the input before TipTap processes it. After parsing, the document should
    // contain a table with a row that has the original cell content.
    // Note: TipTap v3 renderHTML adds <tbody> back in the output — that's
    // expected. What matters is the cell content is preserved.
    const html = editor.getHTML();
    expect(html).toMatch(/<table[^>]*>/); // a table was created
    expect(html).toContain("<tr"); // a row exists
    expect(html).toContain("Cell"); // cell content preserved

    // Verify via JSON that there are no extra tfoot/thead section nodes:
    // the rows should be direct (or tbody-wrapped) table children
    const docJson = editor.getJSON();
    const tableNode = docJson.content?.[0];
    expect(tableNode?.type).toBe("table");
    // The first content node under table should be a tableRow (or tbody → tableRow)
    // but not a tfoot/thead section node in the schema
    const docContent = editor.state.doc.content;
    let foundRow = false;
    docContent.forEach((node) => {
      if (node.type.name === "table") {
        node.content.forEach((child) => {
          if (child.type.name === "tableRow") foundRow = true;
          else
            child.content?.forEach((grandchild) => {
              if (grandchild.type.name === "tableRow") foundRow = true;
            });
        });
      }
    });
    expect(foundRow).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// FR-006: Web-paste regression — mixed text/html + image/* clipboard
// ---------------------------------------------------------------------------
describe("FR-006: hasOnlyImageContent", () => {
  it("returns false when clipboard has both text/html and image/png", () => {
    const clipboard = makeClipboard(
      [{ type: "text/html" }, { type: "image/png" }],
      {
        "text/html": '<p>Hello <img src="https://example.com/x.png"></p>',
      },
    );
    expect(hasOnlyImageContent(clipboard)).toBe(false);
  });

  it("returns true when clipboard has only image/png (no text/html)", () => {
    const clipboard = makeClipboard([{ type: "image/png" }]);
    expect(hasOnlyImageContent(clipboard)).toBe(true);
  });

  it("returns false when clipboard has no image items at all", () => {
    const clipboard = makeClipboard([{ type: "text/plain" }], {
      "text/plain": "hello",
    });
    expect(hasOnlyImageContent(clipboard)).toBe(false);
  });

  it("processPasteContent does NOT short-circuit when both text/html and image/* present", () => {
    const htmlContent = "<p>Hello from webpage</p>";
    const clipboard = makeClipboard(
      [{ type: "text/html" }, { type: "image/png" }],
      {
        "text/html": htmlContent,
        "text/plain": "Hello from webpage",
      },
    );
    const result = processPasteContent(clipboard);
    // Should NOT return isImage:true — should process the HTML instead
    expect(result.isImage).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// FR-004: Unified event pipeline — editorProps handler contracts
// ---------------------------------------------------------------------------
describe("FR-004: imagePasteHandler / imageDragDropHandler contracts", () => {
  it("imageDragDropHandler returns false when no files or image paths in dataTransfer", () => {
    // Import the exported handler — it relies on _moduleEditor/_moduleVscodeApi being null
    // at this point so it should return false

    const {
      imageDragDropHandler,
      // eslint-disable-next-line @typescript-eslint/no-require-imports
    } = require("../../webview/features/image/dragDrop");
    const mockDt = { files: [], getData: () => "" } as unknown as DataTransfer;
    const mockEvent = { dataTransfer: mockDt } as unknown as DragEvent;
    const result = imageDragDropHandler(null, mockEvent, null, false);
    // Module refs not set up → returns false (graceful no-op)
    expect(result).toBe(false);
  });

  it("imagePasteHandler returns false when clipboard has no image content", () => {
    const {
      imagePasteHandler,
      // eslint-disable-next-line @typescript-eslint/no-require-imports
    } = require("../../webview/features/image/dragDrop");
    const mockClipboard = makeClipboard([{ type: "text/plain" }], {
      "text/plain": "just text",
    });
    const mockEvent = {
      clipboardData: mockClipboard,
    } as unknown as ClipboardEvent;
    const result = imagePasteHandler(null, mockEvent, null);
    // No image items → returns false, letting clipboardHandling.ts process it
    expect(result).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Regression: Plain text paste (non-markdown) must not be silently dropped
// Issue: When pasting plain English text (not markdown syntax), the text
// was silently dropped because clipboardHandling had no fallback case.
// ---------------------------------------------------------------------------
describe("Regression: Plain text paste (non-markdown) should not drop content", () => {
  it("processPasteContent returns plain text with wasConverted=false when text is not markdown", () => {
    // Plain English text with no markdown syntax
    const plainText =
      "On the Import your project to GitHub page, enter the URL:";
    const clipboard = makeClipboard([{ type: "text/plain" }], {
      "text/plain": plainText,
    });
    const result = processPasteContent(clipboard);

    // Should recognize this is plain text, not markdown
    expect(result.wasConverted).toBe(false);
    expect(result.content).toBe(plainText);
    expect(result.isMarkdown).toBe(false);
    expect(result.isImage).toBe(false);
  });

  it("processPasteContent detects markdown tables as markdown", () => {
    const markdown = "| A | B |\n| --- | --- |\n| x | y |";
    const clipboard = makeClipboard([{ type: "text/plain" }], {
      "text/plain": markdown,
    });
    const result = processPasteContent(clipboard);

    // Should recognize this IS markdown
    expect(result.wasConverted).toBe(true);
    expect(result.isMarkdown).toBe(true);
  });

  it("processPasteContent handles URL-containing plain text without treating it as markdown", () => {
    // This simulates copying a code block that contains a URL
    const textWithUrl =
      "Enter this URL: https://github.com/example/repo/archive/main.zip";
    const clipboard = makeClipboard([{ type: "text/plain" }], {
      "text/plain": textWithUrl,
    });
    const result = processPasteContent(clipboard);

    // URL alone should not trigger markdown detection
    expect(result.content).toBe(textWithUrl);
    expect(result.isImage).toBe(false);
  });
});
