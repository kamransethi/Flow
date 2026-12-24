import {
  createHtmlRenderer,
  clampImageDimensionsToPage,
} from "../../../features/documentSerializer/renderers/htmlRenderer";
import { walkPmJson } from "../../../features/documentSerializer/walker";
import type {
  ProseMirrorJSON,
  WalkContext,
  DiagramAsset,
} from "../../../features/documentSerializer/types";

const ctx = (): WalkContext => ({
  assets: new Map(),
  localImages: new Map(),
});

function render(doc: ProseMirrorJSON, extraCtx?: Partial<WalkContext>): string {
  return walkPmJson(doc, createHtmlRenderer(), { ...ctx(), ...extraCtx });
}

describe("HtmlRenderer — basic blocks", () => {
  it("renders paragraph", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Hi" }] }],
    };
    expect(render(doc)).toBe("<p>Hi</p>");
  });

  it("renders heading h2", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "Section" }],
        },
      ],
    };
    expect(render(doc)).toBe("<h2>Section</h2>");
  });

  it("renders code block with language class", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "codeBlock",
          attrs: { language: "typescript" },
          content: [{ type: "text", text: "const x = 1;" }],
        },
      ],
    };
    expect(render(doc)).toContain('class="language-typescript"');
    expect(render(doc)).toContain("const x = 1;");
  });

  it("renders hardBreak as <br>", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "a" },
            { type: "hardBreak" },
            { type: "text", text: "b" },
          ],
        },
      ],
    };
    expect(render(doc)).toBe("<p>a<br>b</p>");
  });

  it("renders horizontalRule as <hr>", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [{ type: "horizontalRule" }],
    };
    expect(render(doc)).toBe("<hr>");
  });
});

describe("HtmlRenderer — diagram node", () => {
  it("emits img with base64 data URL when asset is present", () => {
    const asset: DiagramAsset = {
      nodeId: "d1",
      format: "mermaid",
      pngDataUrl: "data:image/png;base64,ABC",
    };
    const assets = new Map([["d1", asset]]);
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "mermaid",
          attrs: { nodeId: "d1" },
          content: [{ type: "text", text: "graph LR" }],
        },
      ],
    };
    const html = render(doc, { assets });
    expect(html).toContain('<img src="data:image/png;base64,ABC"');
    expect(html).toContain('alt="diagram"');
  });

  it("emits placeholder comment when asset is missing", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "mermaid",
          attrs: { nodeId: "missing" },
          content: [{ type: "text", text: "graph LR" }],
        },
      ],
    };
    const html = render(doc);
    expect(html).toContain("[diagram unavailable]");
  });
});

describe("HtmlRenderer — text marks", () => {
  it("wraps bold text in <strong>", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Bold", marks: [{ type: "bold" }] }],
        },
      ],
    };
    expect(render(doc)).toBe("<p><strong>Bold</strong></p>");
  });

  it("wraps italic text in <em>", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Em", marks: [{ type: "italic" }] }],
        },
      ],
    };
    expect(render(doc)).toBe("<p><em>Em</em></p>");
  });

  it("preserves a textStyle color mark instead of silently dropping it", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "red text",
              marks: [{ type: "textStyle", attrs: { color: "#ff0000" } }],
            },
          ],
        },
      ],
    };
    const html = render(doc);
    expect(html).toContain("color: #ff0000");
    expect(html).toContain("red text");
  });

  it("rejects a textStyle color value containing a quote instead of letting it break out of the style attribute", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "malicious text",
              marks: [
                {
                  type: "textStyle",
                  attrs: { color: '"; color: red; --x="' },
                },
              ],
            },
          ],
        },
      ],
    };
    const html = render(doc);
    expect(html).not.toContain('style="color: "; color: red; --x=""');
    // Not on the safe-color allowlist at all — dropped entirely rather than
    // escaped, so no <span> (and no risk of an escaping bug re-opening this).
    expect(html).not.toContain("<span");
    expect(html).toContain("malicious text");
  });

  it("drops a textStyle color value containing CSS syntax instead of rendering it unstyled-but-injected", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "tracked text",
              marks: [
                {
                  type: "textStyle",
                  attrs: {
                    color: "red; background: url(https://evil.example/x.png)",
                  },
                },
              ],
            },
          ],
        },
      ],
    };
    const html = render(doc);
    expect(html).not.toContain("url(");
    expect(html).not.toContain("evil.example");
    expect(html).not.toContain("<span");
    expect(html).toContain("tracked text");
  });

  it("renders highlight mark as inline-style span (DOCX-safe) not <mark>", () => {
    // Regression test: <mark> is not mapped by @turbodocx/html-to-docx — the yellow
    // background was silently dropped in DOCX exports. An inline background-color
    // style on <span> produces w:shd in the OOXML. Chrome (PDF) renders both forms
    // identically so this change does not regress PDF output.
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "highlighted text",
              marks: [{ type: "highlight" }],
            },
          ],
        },
      ],
    };
    const html = render(doc);
    expect(html).toContain("highlighted text");
    expect(html).toContain("background-color:#ffeb3b");
    expect(html).not.toContain("<mark>");
  });
});

describe("HtmlRenderer — visitHtmlComment", () => {
  it("emits block comment verbatim (rawComment already includes delimiters)", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "htmlCommentBlock",
          content: [{ type: "text", text: "<!-- block note -->" }],
        },
      ],
    };
    expect(render(doc)).toBe("<!-- block note -->");
  });

  it("emits verbatim without double-escaping special characters", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "htmlCommentBlock",
          content: [{ type: "text", text: "<!-- a & b <tag> -->" }],
        },
      ],
    };
    expect(render(doc)).toBe("<!-- a & b <tag> -->");
  });

  it("renders inline comment verbatim inside a paragraph", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "before " },
            {
              type: "htmlCommentInline",
              content: [{ type: "text", text: "<!-- note -->" }],
            },
            { type: "text", text: " after" },
          ],
        },
      ],
    };
    expect(render(doc)).toBe("<p>before <!-- note --> after</p>");
  });
});

describe("htmlRenderer — linkedContent bpmn with PNG asset", () => {
  it("emits <img> when asset has pngDataUrl", () => {
    const asset: DiagramAsset = {
      nodeId: "bpmn-42",
      format: "bpmn",
      pngDataUrl: "data:image/png;base64,BPMNPNG",
    };
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "linkedContent",
          attrs: { format: "bpmn", nodeId: "bpmn-42" },
          content: [{ type: "text", text: "<bpmn/>" }],
        },
      ],
    };
    expect(render(doc, { assets: new Map([["bpmn-42", asset]]) })).toContain(
      '<img src="data:image/png;base64,BPMNPNG"',
    );
  });

  it("emits unavailable placeholder when no asset", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "linkedContent",
          attrs: { format: "bpmn", nodeId: "bpmn-1" },
          content: [],
        },
      ],
    };
    expect(render(doc)).toContain("[diagram unavailable]");
  });
});

describe("htmlRenderer — linkedContent spreadsheet", () => {
  it("emits <table> with header and data rows", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "linkedContent",
          attrs: { format: "spreadsheet", nodeId: "s1" },
          content: [
            { type: "text", text: "Product,Price\nApple,1.99\nBanana,0.79" },
          ],
        },
      ],
    };
    const html = render(doc);
    expect(html).toContain("<table>");
    expect(html).toContain("<th><strong>Product</strong></th>");
    expect(html).toContain("<td>Apple</td>");
    expect(html).toContain("<td>0.79</td>");
  });
});

describe("htmlRenderer — htmlComment (realistic fixture with delimiters)", () => {
  it("emits verbatim HTML comment (rawComment stores full delimiters)", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "htmlCommentBlock",
          content: [{ type: "text", text: "<!-- this is a comment -->" }],
        },
      ],
    };
    expect(render(doc)).toBe("<!-- this is a comment -->");
  });
});

describe("HtmlRenderer — external content", () => {
  it("emits a plain reference, not an image or table", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "linkedContent",
          attrs: {
            format: "spreadsheet",
            mode: "external",
            filePath: "data/budget.ironcalc",
            name: "budget",
          },
          content: [],
        },
      ],
    };
    const html = render(doc);
    expect(html).toContain("budget");
    expect(html).not.toContain("<table>");
    expect(html).not.toContain("<img");
  });
});

describe("HtmlRenderer — external drawing with a captured preview", () => {
  const doc: ProseMirrorJSON = {
    type: "doc",
    content: [
      {
        type: "linkedContent",
        attrs: {
          format: "drawing",
          mode: "external",
          filePath: "assets/chain.excalidraw",
          name: "chain",
        },
        content: [],
      },
    ],
  };

  it("embeds the captured image instead of the file reference", () => {
    const assets = new Map<string, DiagramAsset>([
      [
        "drawing-external-0",
        {
          nodeId: "drawing-external-0",
          format: "drawing",
          pngDataUrl: "data:image/png;base64,AAAA",
        },
      ],
    ]);
    const html = render(doc, { assets });
    expect(html).toContain('<img src="data:image/png;base64,AAAA"');
    expect(html).not.toContain("external drawing file");
  });

  it("embeds a linked BPMN preview from its bpmn-external asset", () => {
    const bpmnDoc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "linkedContent",
          attrs: {
            format: "bpmn",
            mode: "external",
            filePath: "flow.bpmn",
            name: "flow",
          },
          content: [],
        },
      ],
    };
    const assets = new Map<string, DiagramAsset>([
      [
        "bpmn-external-0",
        {
          nodeId: "bpmn-external-0",
          format: "bpmn",
          pngDataUrl: "data:image/png;base64,BBBB",
        },
      ],
    ]);
    expect(render(bpmnDoc, { assets })).toContain("data:image/png;base64,BBBB");
  });

  it("embeds a linked DMN preview from its dmn-external asset", () => {
    const dmnDoc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "linkedContent",
          attrs: {
            format: "dmn",
            mode: "external",
            filePath: "decisions/order.dmn",
            name: "order",
          },
          content: [],
        },
      ],
    };
    const assets = new Map<string, DiagramAsset>([
      [
        "dmn-external-0",
        {
          nodeId: "dmn-external-0",
          format: "dmn",
          pngDataUrl: "data:image/png;base64,DMNPREVIEW",
        },
      ],
    ]);
    expect(render(dmnDoc, { assets })).toContain(
      "data:image/png;base64,DMNPREVIEW",
    );
    expect(render(dmnDoc)).toContain("external dmn file");
  });

  it("keeps the file reference when no preview was captured", () => {
    expect(render(doc)).toContain("external drawing file");
  });
});

describe("HtmlRenderer — linkedContent form", () => {
  it("exports an inline form schema as a preformatted code block, never dropping it", () => {
    const formDoc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "linkedContent",
          attrs: { format: "form", mode: "inline" },
          content: [
            { type: "text", text: '{"type":"default","components":[]}' },
          ],
        },
      ],
    };
    const html = render(formDoc);
    expect(html).toBe(
      '<pre><code class="language-form">{&quot;type&quot;:&quot;default&quot;,&quot;components&quot;:[]}</code></pre>',
    );
  });

  it("renders an empty inline form as nothing and an external .form as a file reference", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "linkedContent",
          attrs: { format: "form", mode: "inline" },
          content: [],
        },
        {
          type: "linkedContent",
          attrs: {
            format: "form",
            mode: "external",
            filePath: "forms/intake.form",
            name: "intake",
          },
          content: [],
        },
      ],
    };
    const html = render(doc);
    expect(html).not.toContain("language-form");
    expect(html).toContain("intake");
    expect(html).toContain("external form file");
  });
});

describe("HtmlRenderer — image dimensions", () => {
  it("preserves width/height on resized images instead of dropping them", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: { src: "a.png", alt: "", width: "200", height: "100" },
        },
      ],
    };
    const html = render(doc);
    expect(html).toContain('width="200"');
    expect(html).toContain('height="100"');
  });

  it("does not crash when width/height are still live numbers (pre-save resize)", () => {
    // customImage.ts's resize handler calls updateAttributes with
    // Math.round(...) results — raw numbers, not strings — before any
    // save/reload round-trips them through markdown serialization.
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: {
            src: "a.png",
            alt: "",
            width: 200,
            height: 100,
          },
        },
      ],
    };
    expect(() => render(doc)).not.toThrow();
    const html = render(doc);
    expect(html).toContain('width="200"');
    expect(html).toContain('height="100"');
  });

  it("clamps an image wider than the Word page's printable width, preserving aspect ratio", () => {
    // Regression test: @turbodocx/html-to-docx bakes the raw width/height
    // attribute straight into the DOCX XML — it does not honor the
    // `img { max-width: 100% }` CSS rule the way a browser (PDF path) does.
    // A screenshot resized to 900px wide therefore overflowed the printable
    // page area in Word exports.
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: { src: "wide.png", alt: "", width: "900", height: "450" },
        },
      ],
    };
    const html = render(doc);
    const widthMatch = html.match(/width="(\d+)"/);
    const heightMatch = html.match(/height="(\d+)"/);
    expect(widthMatch).not.toBeNull();
    expect(heightMatch).not.toBeNull();

    const clampedWidth = Number(widthMatch![1]);
    const clampedHeight = Number(heightMatch![1]);
    expect(clampedWidth).toBeLessThan(900);
    // A bit smaller than the page width, not touching the edge.
    expect(clampedWidth).toBeLessThanOrEqual(672);
    // Aspect ratio (2:1) is preserved.
    expect(clampedHeight).toBe(Math.round(clampedWidth / 2));
  });

  it("leaves a small image untouched", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: { src: "small.png", alt: "", width: "300", height: "150" },
        },
      ],
    };
    const html = render(doc);
    expect(html).toContain('width="300"');
    expect(html).toContain('height="150"');
  });
});

describe("clampImageDimensionsToPage", () => {
  it("passes through when no width is given", () => {
    expect(clampImageDimensionsToPage(undefined, undefined)).toEqual({
      width: undefined,
      height: undefined,
    });
  });

  it("passes through a non-numeric width unchanged", () => {
    expect(clampImageDimensionsToPage("50%", undefined)).toEqual({
      width: "50%",
      height: undefined,
    });
  });

  it("scales width only (no height provided) when over the page width", () => {
    const { width, height } = clampImageDimensionsToPage("1000", undefined);
    expect(Number(width)).toBeLessThan(1000);
    expect(height).toBeUndefined();
  });
});

describe("HtmlRenderer — markdownFileLink", () => {
  // Regression: `[text](note.md)` links are parsed into a `markdownFileLink`
  // atom node (MarkdownFileLinkNode.ts) that the walker had no case for, so
  // every note link fell through to visitUnknown and vanished from
  // HTML/PDF/DOCX exports as `<!-- unknown node: markdownFileLink -->`.
  it("exports a note link as an anchor with its original text", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "See " },
            {
              type: "markdownFileLink",
              attrs: { href: "docs/other.md", text: "Other note" },
            },
          ],
        },
      ],
    };
    expect(render(doc)).toBe(
      '<p>See <a href="docs/other.md">Other note</a></p>',
    );
  });

  it("falls back to the href when the link text is empty", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "markdownFileLink", attrs: { href: "other.md", text: "" } },
          ],
        },
      ],
    };
    expect(render(doc)).toBe('<p><a href="other.md">other.md</a></p>');
  });
});
