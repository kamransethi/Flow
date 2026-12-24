/**
 * @jest-environment jsdom
 */

import { getSchema } from "@tiptap/core";
import { MarkdownManager } from "@tiptap/markdown";
import { Document } from "@tiptap/extension-document";
import { HardBreak } from "@tiptap/extension-hard-break";
import { Text } from "@tiptap/extension-text";
import Paragraph from "@tiptap/extension-paragraph";
import {
  GenericHTMLBlock,
  GenericHTMLInline,
} from "../../webview/extensions/htmlPreservation";
import {
  HtmlCommentInline,
  HtmlCommentBlock,
  setPreserveHtmlComments,
} from "../../webview/extensions/htmlComment";

function createManager() {
  return new MarkdownManager({
    markedOptions: { gfm: true, breaks: true },
    extensions: [
      Document,
      Paragraph,
      HardBreak,
      Text,
      HtmlCommentInline,
      HtmlCommentBlock,
      GenericHTMLInline,
      GenericHTMLBlock,
    ],
  });
}

// ---------------------------------------------------------------------------
// Block-level comments
// ---------------------------------------------------------------------------

describe("HtmlCommentBlock", () => {
  afterEach(() => setPreserveHtmlComments(false));

  it("preserves a standalone block comment when enabled", () => {
    setPreserveHtmlComments(true);
    const manager = createManager();
    const doc = manager.parse("<!-- TODO: fix this -->\n");

    expect(doc).toEqual({
      type: "doc",
      content: [
        {
          type: "htmlCommentBlock",
          content: [{ type: "text", text: "<!-- TODO: fix this -->" }],
        },
      ],
    });
  });

  it("round-trips a block comment through serialize", () => {
    setPreserveHtmlComments(true);
    const manager = createManager();
    const md = "<!-- TODO: fix this -->\n";
    const doc = manager.parse(md);
    const out = manager.serialize(doc);

    expect(out.trim()).toBe("<!-- TODO: fix this -->");
  });

  it("round-trips a multi-line block comment", () => {
    setPreserveHtmlComments(true);
    const manager = createManager();
    const md = "<!--\nline 1\nline 2\n-->\n";
    const doc = manager.parse(md);
    const out = manager.serialize(doc);

    expect(out.trim()).toBe("<!--\nline 1\nline 2\n-->");
  });

  it("does NOT preserve block comments when disabled", () => {
    setPreserveHtmlComments(false);
    const manager = createManager();
    const doc = manager.parse("<!-- hidden -->\n");

    const hasComment = (doc.content || []).some(
      (n: any) => n.type === "htmlCommentBlock",
    );
    expect(hasComment).toBe(false);
  });

  it("node is not an atom (has no atom property set)", () => {
    // atom: true would mean the node schema has isLeaf=true.
    // With content:"text*" and no atom flag, isLeaf must be false.
    // MarkdownManager does not expose .schema; use getSchema() from @tiptap/core directly.
    const schema = getSchema([
      Document,
      Paragraph,
      HardBreak,
      Text,
      HtmlCommentInline,
      HtmlCommentBlock,
      GenericHTMLInline,
      GenericHTMLBlock,
    ]);
    const nodeType = schema?.nodes?.htmlCommentBlock;
    expect(nodeType).toBeDefined();
    expect(nodeType.isLeaf).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Inline comments
// ---------------------------------------------------------------------------

describe("HtmlCommentInline", () => {
  afterEach(() => setPreserveHtmlComments(false));

  it("preserves an inline comment within a paragraph", () => {
    setPreserveHtmlComments(true);
    const manager = createManager();
    const doc = manager.parse("hello <!-- note --> world\n");

    const para = doc.content?.[0];
    expect(para?.type).toBe("paragraph");

    const commentNode = para?.content?.find(
      (n: any) => n.type === "htmlCommentInline",
    );
    expect(commentNode).toBeDefined();
    expect(commentNode?.content?.[0]?.text).toBe("<!-- note -->");
  });

  it("round-trips inline comment through serialize", () => {
    setPreserveHtmlComments(true);
    const manager = createManager();
    const md = "hello <!-- note --> world\n";
    const doc = manager.parse(md);
    const out = manager.serialize(doc);

    expect(out.trim()).toBe("hello <!-- note --> world");
  });

  it("comment at line start is block HTML — not captured as inline", () => {
    setPreserveHtmlComments(true);
    const manager = createManager();
    const doc = manager.parse("<!-- start --> some text\n");

    const para = doc.content?.[0];
    const commentNode = (para?.content || []).find(
      (n: any) => n.type === "htmlCommentInline",
    );
    expect(commentNode).toBeUndefined();
  });

  it("preserves comment at end of paragraph", () => {
    setPreserveHtmlComments(true);
    const manager = createManager();
    const md = "some text <!-- end -->\n";
    const doc = manager.parse(md);
    const out = manager.serialize(doc);

    expect(out.trim()).toBe("some text <!-- end -->");
  });

  it("does NOT capture inline comments when disabled", () => {
    setPreserveHtmlComments(false);
    const manager = createManager();
    const doc = manager.parse("text <!-- hidden --> more\n");

    const para = doc.content?.[0];
    const commentNode = para?.content?.find(
      (n: any) => n.type === "htmlCommentInline",
    );
    expect(commentNode).toBeUndefined();
  });

  it("node is not an atom (has no atom property set)", () => {
    // MarkdownManager does not expose .schema; use getSchema() from @tiptap/core directly.
    const schema = getSchema([
      Document,
      Paragraph,
      HardBreak,
      Text,
      HtmlCommentInline,
      HtmlCommentBlock,
      GenericHTMLInline,
      GenericHTMLBlock,
    ]);
    const nodeType = schema?.nodes?.htmlCommentInline;
    expect(nodeType).toBeDefined();
    expect(nodeType.isLeaf).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// renderMarkdown (serialization)
// ---------------------------------------------------------------------------

describe("renderMarkdown", () => {
  beforeAll(() => setPreserveHtmlComments(true));
  afterAll(() => setPreserveHtmlComments(false));

  it("serialises inline comment node back to raw markdown", () => {
    const manager = createManager();
    const doc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "before " },
            {
              type: "htmlCommentInline",
              content: [{ type: "text", text: "<!-- x -->" }],
            },
            { type: "text", text: " after" },
          ],
        },
      ],
    };
    const out = manager.serialize(doc);
    expect(out.trim()).toBe("before <!-- x --> after");
  });

  it("serialises block comment node with trailing newline", () => {
    const manager = createManager();
    const doc = {
      type: "doc",
      content: [
        {
          type: "htmlCommentBlock",
          content: [{ type: "text", text: "<!-- block -->" }],
        },
      ],
    };
    const out = manager.serialize(doc);
    expect(out.trim()).toBe("<!-- block -->");
  });

  it("serialises empty inline comment node as <!-- -->", () => {
    const manager = createManager();
    const doc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "htmlCommentInline",
              content: [],
            },
          ],
        },
      ],
    };
    const out = manager.serialize(doc);
    expect(out.trim()).toBe("<!-- -->");
  });

  it("serialises empty block comment node as <!-- -->", () => {
    const manager = createManager();
    const doc = {
      type: "doc",
      content: [
        {
          type: "htmlCommentBlock",
          content: [],
        },
      ],
    };
    const out = manager.serialize(doc);
    expect(out.trim()).toBe("<!-- -->");
  });
});
