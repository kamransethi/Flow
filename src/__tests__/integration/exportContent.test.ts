/**
 * Export Content Tests
 *
 * Tests the content collection and Mermaid conversion functionality
 * for document export (PDF/Word).
 */

import type { Editor } from "@tiptap/core";
import { setOfkExportRenderer } from "../../webview/shared/ofkExportRenderer";
import {
  getDocumentTitle,
  collectDocumentPayload,
} from "../../webview/utils/exportContent";

// Mock Editor instance with minimal interface
const createMockEditor = (htmlContent: string): Editor => {
  // Extract H1 text from HTML for AST-based implementation
  let h1Text = "";
  const h1Match = htmlContent.match(/<h1[^>]*>(.*?)<\/h1>/);
  if (h1Match) {
    let text = h1Match[1];
    text = text.replace(/<[^>]+>/g, ""); // Strip tags
    text = text.replace(/&amp;/g, "&"); // Decode common entities
    text = text.replace(/&lt;/g, "<");
    text = text.replace(/&gt;/g, ">");
    text = text.replace(/&quot;/g, '"');
    text = text.replace(/&#39;/g, "'");
    h1Text = text;
  }

  return {
    view: {
      dom: {
        querySelector: (selector: string) => {
          if (selector === "h1") {
            // Parse HTML to find h1
            const h1Match = htmlContent.match(/<h1[^>]*>(.*?)<\/h1>/);
            if (h1Match) {
              // Simulate browser textContent behavior: strip tags and decode entities
              let text = h1Match[1];
              text = text.replace(/<[^>]+>/g, ""); // Strip tags
              text = text.replace(/&amp;/g, "&"); // Decode common entities
              text = text.replace(/&lt;/g, "<");
              text = text.replace(/&gt;/g, ">");
              text = text.replace(/&quot;/g, '"');
              text = text.replace(/&#39;/g, "'");
              return {
                textContent: text,
              };
            }
          }
          return null;
        },
      },
    },
    state: {
      doc: {
        descendants: (callback: (node: any) => boolean) => {
          // Mock AST-based implementation: simulate a heading node if H1 exists
          if (h1Text) {
            const headingNode = {
              type: { name: "heading" },
              attrs: { level: 1 },
              textContent: h1Text,
            };
            callback(headingNode);
          }
        },
      },
    },
  } as unknown as Editor;
};

describe("getDocumentTitle", () => {
  it("should extract title from first H1 heading", () => {
    const editor = createMockEditor("<h1>My Document Title</h1><p>Content</p>");
    const title = getDocumentTitle(editor);
    expect(title).toBe("My Document Title");
  });

  it("should trim whitespace from title", () => {
    const editor = createMockEditor("<h1>  Spaced Title  </h1>");
    const title = getDocumentTitle(editor);
    expect(title).toBe("Spaced Title");
  });

  it('should return "Untitled Document" when no H1 exists', () => {
    const editor = createMockEditor("<h2>Heading 2</h2><p>Content</p>");
    const title = getDocumentTitle(editor);
    expect(title).toBe("Untitled Document");
  });

  it('should return "Untitled Document" for empty document', () => {
    const editor = createMockEditor("");
    const title = getDocumentTitle(editor);
    expect(title).toBe("Untitled Document");
  });

  it("should handle H1 with HTML entities", () => {
    const editor = createMockEditor("<h1>Document &amp; Title</h1>");
    const title = getDocumentTitle(editor);
    expect(title).toBe("Document & Title");
  });

  it("should handle H1 with nested formatting", () => {
    const editor = createMockEditor("<h1><strong>Bold</strong> Title</h1>");
    const title = getDocumentTitle(editor);
    expect(title).toBe("Bold Title");
  });
});

describe("Export Content Integration", () => {
  it("should identify content that needs export", () => {
    // This is a placeholder test for the export flow
    // In a full implementation, we'd test collectExportContent
    expect(true).toBe(true);
  });
});

describe("Mermaid SVG to PNG Conversion", () => {
  it("should handle SVG elements for export", () => {
    // This is a placeholder for testing SVG to PNG conversion
    // Full implementation would test svgToPng with mock canvas
    expect(true).toBe(true);
  });
});

function createMockEditorForLinkedContent(
  nodes: Array<{
    type: string;
    attrs: Record<string, unknown>;
    textContent?: string;
  }>,
): { editor: Editor; nodeDOMSpy: jest.Mock } {
  const nodeDOMSpy = jest.fn().mockReturnValue(null);
  const editor = {
    getJSON: () => ({ type: "doc", content: [] }),
    view: { nodeDOM: nodeDOMSpy },
    state: {
      doc: {
        descendants: (callback: (node: unknown, pos: number) => boolean) => {
          nodes.forEach((n, i) =>
            callback(
              {
                type: { name: n.type },
                attrs: n.attrs,
                textContent: n.textContent ?? "",
              },
              i,
            ),
          );
        },
      },
    },
  } as unknown as Editor;
  return { editor, nodeDOMSpy };
}

describe("collectDocumentPayload — local image resolution", () => {
  // Regression test: images parsed from raw markdown text (contentType:
  // "markdown") never get a "markdown-src" attr populated — only the base
  // @tiptap/extension-image parseMarkdown hook runs, which sets `src` (see
  // node_modules/@tiptap/extension-image parseMarkdown: `{ src: token.href }`).
  // CustomImage only backfills "markdown-src" via its HTML parseHTML rule,
  // which never fires for markdown-sourced content. Before the fix,
  // collectDocumentPayload only read node.attrs["markdown-src"] and silently
  // dropped these images from `localImages`, so the export pipeline couldn't
  // resolve them to an absolute path — they were rendered as unresolvable
  // relative <img src="..."> in DOCX/PDF exports.
  it("collects a local image whose node has only `src` (no markdown-src)", async () => {
    const { editor } = createMockEditorForLinkedContent([
      {
        type: "image",
        attrs: { src: "media/existing_app.png", "markdown-src": null },
      },
    ]);
    const payload = await collectDocumentPayload(
      editor,
      "docx",
      "/workspace/docs/README.md",
    );
    expect(payload.localImages).toEqual([
      {
        relativeSrc: "media/existing_app.png",
        absolutePath: "/workspace/docs/media/existing_app.png",
      },
    ]);
  });

  it("URL-decodes the path and ignores ?query / #fragment, keeping relativeSrc verbatim", async () => {
    const { editor } = createMockEditorForLinkedContent([
      {
        type: "image",
        attrs: { src: "media/my%20img.png?raw=1#top", "markdown-src": null },
      },
    ]);
    const payload = await collectDocumentPayload(
      editor,
      "docx",
      "/workspace/docs/README.md",
    );
    expect(payload.localImages).toEqual([
      {
        relativeSrc: "media/my%20img.png?raw=1#top",
        absolutePath: "/workspace/docs/media/my img.png",
      },
    ]);
  });

  it("flags an unparseable frontmatter block", async () => {
    const { editor } = createMockEditorForLinkedContent([]);
    const payload = await collectDocumentPayload(
      editor,
      "pdf",
      "/workspace/docs/README.md",
      "title: [unclosed\n  : :",
    );
    expect(payload.frontmatter).toEqual({});
    expect(payload.frontmatterUnreadable).toBe(true);
    const ok = await collectDocumentPayload(
      editor,
      "pdf",
      "/workspace/docs/README.md",
      "title: Fine",
    );
    expect(ok.frontmatterUnreadable).toBe(false);
  });

  it("still prefers markdown-src over src when both are present", async () => {
    const { editor } = createMockEditorForLinkedContent([
      {
        type: "image",
        attrs: {
          src: "media/resized-image-200x100.png",
          "markdown-src": "media/original.png",
        },
      },
    ]);
    const payload = await collectDocumentPayload(
      editor,
      "docx",
      "/workspace/docs/README.md",
    );
    expect(payload.localImages).toEqual([
      {
        relativeSrc: "media/original.png",
        absolutePath: "/workspace/docs/media/original.png",
      },
    ]);
  });
});

describe("collectDocumentPayload — externally-linked content", () => {
  it("captures a linked drawing's preview on its own drawing-external sequence", async () => {
    const { editor, nodeDOMSpy } = createMockEditorForLinkedContent([
      {
        type: "linkedContent",
        attrs: {
          format: "drawing",
          mode: "external",
          filePath: "diagrams/architecture.excalidraw",
          name: "architecture",
        },
      },
    ]);
    const payload = await collectDocumentPayload(
      editor,
      "pdf",
      "/workspace/doc.md",
    );
    expect(payload.assets.map((a) => a.nodeId)).toEqual(["drawing-external-0"]);
    expect(nodeDOMSpy).toHaveBeenCalled();
  });

  it("captures a linked BPMN preview on its own bpmn-external sequence", async () => {
    const { editor } = createMockEditorForLinkedContent([
      {
        type: "linkedContent",
        attrs: {
          format: "bpmn",
          mode: "external",
          filePath: "diagrams/flow.bpmn",
          name: "flow",
        },
      },
      { type: "linkedContent", attrs: { format: "bpmn", mode: "inline" } },
    ]);
    const payload = await collectDocumentPayload(
      editor,
      "docx",
      "/workspace/doc.md",
    );
    expect(payload.assets.map((a) => a.nodeId)).toEqual([
      "bpmn-external-0",
      "bpmn-0",
    ]);
  });

  it("captures a linked DMN preview on its own dmn-external sequence", async () => {
    const { editor } = createMockEditorForLinkedContent([
      {
        type: "linkedContent",
        attrs: {
          format: "dmn",
          mode: "external",
          filePath: "decisions/order.dmn",
          name: "order",
        },
      },
      { type: "linkedContent", attrs: { format: "dmn", mode: "inline" } },
    ]);
    const payload = await collectDocumentPayload(
      editor,
      "docx",
      "/workspace/doc.md",
    );
    expect(payload.assets.map((a) => a.nodeId)).toEqual([
      "dmn-external-0",
      "dmn-0",
    ]);
  });

  it("does not capture live form blocks as diagram assets", async () => {
    const { editor, nodeDOMSpy } = createMockEditorForLinkedContent([
      {
        type: "linkedContent",
        attrs: { format: "form", mode: "inline" },
        textContent: '{"type":"default","components":[]}',
      },
    ]);
    const payload = await collectDocumentPayload(
      editor,
      "pdf",
      "/workspace/doc.md",
    );
    expect(payload.assets).toHaveLength(0);
    expect(nodeDOMSpy).not.toHaveBeenCalled();
  });

  it("does not capture other external linkedContent nodes", async () => {
    const { editor, nodeDOMSpy } = createMockEditorForLinkedContent([
      {
        type: "linkedContent",
        attrs: {
          format: "spreadsheet",
          mode: "external",
          filePath: "data/budget.ironcalc",
          name: "budget",
        },
      },
    ]);
    const payload = await collectDocumentPayload(
      editor,
      "pdf",
      "/workspace/doc.md",
    );
    expect(payload.assets).toHaveLength(0);
    expect(nodeDOMSpy).not.toHaveBeenCalled();
  });

  it("still captures a PNG for mode: inline linkedContent diagrams", async () => {
    const { editor, nodeDOMSpy } = createMockEditorForLinkedContent([
      { type: "linkedContent", attrs: { format: "drawing", mode: "inline" } },
    ]);
    await collectDocumentPayload(editor, "pdf", "/workspace/doc.md");
    expect(nodeDOMSpy).toHaveBeenCalled();
  });
});

describe("OFK blocks in the export collector", () => {
  const SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><text>A</text></svg>';
  const render = jest.fn();
  const originalImage = global.Image;

  beforeEach(() => {
    render.mockReset();
    setOfkExportRenderer(render);
    render.mockResolvedValue({
      svg: SVG,
      family: "flowchart",
      views: [],
      view: null,
      problems: [],
    });
    class FakeImage {
      onload: (() => void) | null = null;
      set src(_v: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    global.Image = FakeImage as unknown as typeof Image;
    jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      scale: jest.fn(),
      fillRect: jest.fn(),
      drawImage: jest.fn(),
      fillStyle: "",
    } as unknown as CanvasRenderingContext2D);
    jest
      .spyOn(HTMLCanvasElement.prototype, "toDataURL")
      .mockReturnValue("data:image/png;base64,OFK");
  });

  afterEach(() => {
    global.Image = originalImage;
    jest.restoreAllMocks();
  });

  it("collectDocumentPayload asks the host for a light SVG per ofk node, keyed ofk-N", async () => {
    const { editor } = createMockEditorForLinkedContent([
      { type: "ofk", attrs: { view: "Two" }, textContent: "a -> b" },
      { type: "ofk", attrs: { view: null }, textContent: "c -> d" },
    ]);
    const payload = await collectDocumentPayload(
      editor,
      "docx",
      "/workspace/doc.md",
    );
    expect(render).toHaveBeenCalledWith("a -> b", "Two", "light");
    expect(render).toHaveBeenCalledWith("c -> d", null, "light");
    expect(payload.assets.map((a) => [a.nodeId, a.format])).toEqual([
      ["ofk-0", "ofk"],
      ["ofk-1", "ofk"],
    ]);
    expect(payload.assets[0].pngDataUrl).toBe("data:image/png;base64,OFK");
  });

  it("leaves the asset empty when the engine has no SVG", async () => {
    render.mockResolvedValue({
      svg: null,
      family: "",
      views: [],
      view: null,
      problems: [],
      unavailable: "no engine",
    });
    const { editor } = createMockEditorForLinkedContent([
      { type: "ofk", attrs: { view: null }, textContent: "x" },
    ]);
    const payload = await collectDocumentPayload(editor, "pdf", "/w/d.md");
    expect(payload.assets[0].pngDataUrl).toBe("");
  });
});
