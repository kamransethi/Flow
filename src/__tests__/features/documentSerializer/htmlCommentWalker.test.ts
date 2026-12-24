import { walkPmJson } from "../../../features/documentSerializer/walker";
import type {
  NodeVisitor,
  WalkContext,
  ProseMirrorJSON,
} from "../../../features/documentSerializer/types";

function makeVisitor(overrides: Partial<NodeVisitor> = {}): NodeVisitor {
  return {
    visitDocument: (ch) => ch.join(""),
    visitParagraph: (ch) => `<p>${ch.join("")}</p>`,
    visitHeading: (lvl, ch) => `<h${lvl}>${ch.join("")}</h${lvl}>`,
    visitBlockquote: (ch) => `<bq>${ch.join("")}</bq>`,
    visitBulletList: (items) => `<ul>${items.join("")}</ul>`,
    visitOrderedList: (items, start) =>
      `<ol start="${start}">${items.join("")}</ol>`,
    visitListItem: (ch) => `<li>${ch.join("")}</li>`,
    visitText: (text) => text,
    visitMarkedContent: (rendered) => rendered,
    visitHardBreak: () => "<br>",
    visitHorizontalRule: () => "<hr>",
    visitLink: (href, _title, ch) => `<a href="${href}">${ch.join("")}</a>`,
    visitCodeBlock: (lang, text) => `<code lang="${lang}">${text}</code>`,
    visitCodeInline: (text) => `<code>${text}</code>`,
    visitTable: (rows) => `<table rows="${rows.length}"/>`,
    visitDiagram: (asset) =>
      `<diagram format="${asset.format}" id="${asset.nodeId}"/>`,
    visitImage: (src, alt) => `<img src="${src}" alt="${alt}"/>`,
    visitFrontmatter: () => "",
    visitUnknown: (t) => `<!-- ${t} -->`,
    visitByExtension: (nodeType) => `<!-- ${nodeType} -->`,
    ...overrides,
  };
}

const emptyContext = (): WalkContext => ({
  assets: new Map(),
  localImages: new Map(),
});

// Regression test: htmlCommentBlock/htmlCommentInline now dispatch through
// the extension registry's `visitByExtension` (see
// extensions/htmlComment/serialize.test.ts for the actual comment-rendering
// behavior) instead of the removed `case "htmlCommentBlock": case
// "htmlCommentInline":` fallthrough and the now-removed dedicated
// `visitHtmlComment` NodeVisitor method — this just confirms the walker
// routes both node types there instead of into the switch/default.
describe("walkPmJson — htmlCommentBlock", () => {
  it("dispatches to visitByExtension, not visitUnknown", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "htmlCommentBlock",
          content: [{ type: "text", text: "<!-- block note -->" }],
        },
      ],
    };
    const byExtensionSpy = jest.fn().mockReturnValue("[comment]");
    const unknownSpy = jest.fn();
    const visitor = makeVisitor({
      visitByExtension: byExtensionSpy,
      visitUnknown: unknownSpy,
    });
    const ctx = emptyContext();
    walkPmJson(doc, visitor, ctx);
    expect(byExtensionSpy).toHaveBeenCalledWith(
      "htmlCommentBlock",
      doc.content![0],
      ctx,
      expect.any(Function),
    );
    expect(unknownSpy).not.toHaveBeenCalled();
  });
});

describe("walkPmJson — htmlCommentInline", () => {
  it("dispatches to visitByExtension for inline comment within paragraph", () => {
    const doc: ProseMirrorJSON = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "before " },
            {
              type: "htmlCommentInline",
              content: [{ type: "text", text: "<!-- inline -->" }],
            },
            { type: "text", text: " after" },
          ],
        },
      ],
    };
    const byExtensionSpy = jest.fn().mockReturnValue("[comment]");
    const unknownSpy = jest.fn();
    const visitor = makeVisitor({
      visitByExtension: byExtensionSpy,
      visitUnknown: unknownSpy,
    });
    const ctx = emptyContext();
    const inlineNode = (doc.content![0].content ?? [])[1];
    expect(walkPmJson(doc, visitor, ctx)).toBe("<p>before [comment] after</p>");
    expect(byExtensionSpy).toHaveBeenCalledWith(
      "htmlCommentInline",
      inlineNode,
      ctx,
      expect.any(Function),
    );
    expect(unknownSpy).not.toHaveBeenCalled();
  });
});
