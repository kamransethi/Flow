/** @jest-environment jsdom */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import Highlight from "@tiptap/extension-highlight";
import Paragraph from "@tiptap/extension-paragraph";
import {
  CustomTextStyle,
  TextColorMark,
} from "../../../webview/extensions/textColor";

// Mirrors the Highlight configuration in editorExtensions.ts: <mark> HTML is
// its own marked.js inline token (not the default ==text== syntax), so that
// markdown nested inside <mark>...</mark> is tokenized as markdown rather
// than merged into opaque raw HTML text by @tiptap/markdown's generic
// paired-tag handling.
function createTestEditor(): Editor {
  const element = document.createElement("div");
  document.body.appendChild(element);

  return new Editor({
    element,
    extensions: [
      Highlight.extend({
        markdownTokenizer: {
          name: "highlight",
          level: "inline" as const,
          start: (src: string) => src.match(/<mark(?:\s[^>]*)?>/i)?.index ?? -1,
          tokenize(src: string, _tokens: any, h: any) {
            const rule = /^<mark(?:\s[^>]*)?>([\s\S]*?)<\/mark>/i;
            const match = rule.exec(src);
            if (!match) return undefined;
            return {
              type: "highlight",
              raw: match[0],
              tokens: h.inlineTokens(match[1]),
            };
          },
        },
        renderMarkdown(node: any, h: any) {
          return `<mark>${h.renderChildren(node)}</mark>`;
        },
      }).configure({ HTMLAttributes: { class: "highlight" } }),
      CustomTextStyle,
      TextColorMark,
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4, 5, 6] },
        paragraph: false,
        codeBlock: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        listKeymap: false,
        undoRedo: { depth: 100 },
      } as any),
      Paragraph,
      Markdown.configure({
        markedOptions: { gfm: true, breaks: true },
      }),
    ],
  });
}

describe("Bold markdown nested inside HTML markup", () => {
  it("parses **bold** inside <mark>...</mark> as bold, not literal asterisks", () => {
    const editor = createTestEditor();

    try {
      editor.commands.setContent("<mark>**Bold and highlighted text**</mark>", {
        contentType: "markdown",
      });

      const html = editor.getHTML();
      expect(html).not.toContain("**Bold and highlighted text**");
      expect(html).toMatch(
        /<mark[^>]*>\s*<strong>Bold and highlighted text<\/strong>\s*<\/mark>/,
      );
    } finally {
      editor.destroy();
    }
  });

  it("parses <mark>...</mark> inside **bold** as bold, not literal asterisks", () => {
    const editor = createTestEditor();

    try {
      editor.commands.setContent("**<mark>Bold and highlighted text</mark>**", {
        contentType: "markdown",
      });

      const html = editor.getHTML();
      expect(html).not.toContain("**");
      expect(html).toContain("<strong>Bold and highlighted text</strong>");
      expect(html).toMatch(/<mark[^>]*>.*Bold and highlighted text.*<\/mark>/);
    } finally {
      editor.destroy();
    }
  });

  it('parses **bold** inside <span style="color: ...">...</span> as bold, not literal asterisks', () => {
    const editor = createTestEditor();

    try {
      editor.commands.setContent(
        '<span style="color: #ae2e24">**bold text**</span>',
        { contentType: "markdown" },
      );

      const html = editor.getHTML();
      expect(html).not.toContain("**bold text**");
      expect(html).toContain("<strong>bold text</strong>");

      const markdown = editor.getMarkdown();
      expect(markdown).toContain("**bold text**");
      expect(markdown).toContain("#ae2e24");
    } finally {
      editor.destroy();
    }
  });
});
