/**
 * HTML Comment Preservation Extension
 *
 * Preserves HTML comments (<!-- ... -->) during markdown round-trip.
 * Controlled by the `flow.preserveHtmlComments` config.
 *
 * Two nodes are exported:
 *  - HtmlCommentInline: captures inline comments within text
 *  - HtmlCommentBlock: captures standalone (block-level) comments
 *
 * Both nodes use content:"text*" so ProseMirror manages the text directly.
 * The full raw comment string (including <!-- and -->) is the editable content.
 */

import { Node, type JSONContent } from "@tiptap/core";

// ---------------------------------------------------------------------------
// Module-level flag – toggled by `setPreserveHtmlComments()` from editor.ts
// ---------------------------------------------------------------------------
// Matches the `preserveHtmlComments` setting default (true), so content parsed
// before the first settings message never drops comments.
let preserveComments = true;

/** Allow editor.ts to flip the feature on/off at runtime. */
export function setPreserveHtmlComments(value: boolean) {
  preserveComments = value;
}

// ---------------------------------------------------------------------------
// Marked inline extension – intercepts <!-- ... --> in inline content
// ---------------------------------------------------------------------------
function inlineCommentStart(src: string): number {
  if (!preserveComments) return -1;
  return src.indexOf("<!--");
}

function tokenizeInlineComment(
  src: string,
): { type: "htmlComment"; raw: string; text: string } | undefined {
  if (!preserveComments) return undefined;
  const match = /^<!--[\s\S]*?-->/.exec(src);
  if (match) {
    return {
      type: "htmlComment",
      raw: match[0],
      text: match[0],
    };
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Inline Comment Node
// ---------------------------------------------------------------------------

/**
 * Inline node that preserves HTML comments within running text.
 * e.g. `Some text <!-- hidden note --> more text`
 *
 * The full raw string (including delimiters) is stored as editable text
 * content. ProseMirror manages the text — undo/redo and cursor movement
 * work without any custom event handling.
 */
export const HtmlCommentInline = Node.create({
  name: "htmlCommentInline",
  group: "inline",
  inline: true,
  content: "text*",
  marks: "",
  code: true,
  priority: 10,

  markdownTokenName: "htmlComment",

  // The editor parses with its own isolated Marked instance
  // (editorExtensions.ts); this instance-scoped tokenizer keeps inline
  // comments on load and save.
  markdownTokenizer: {
    name: "htmlComment",
    level: "inline",
    start: inlineCommentStart,
    tokenize: tokenizeInlineComment,
  },

  parseHTML() {
    return [{ tag: "span[data-html-comment-inline]" }];
  },

  renderHTML() {
    return [
      "span",
      { class: "html-comment-node", "data-html-comment-inline": "" },
      0,
    ];
  },

  parseMarkdown(token: any) {
    if (!preserveComments) return [];
    const raw = token.raw || token.text || "";
    if (!raw.startsWith("<!--")) return [];
    return {
      type: "htmlCommentInline" as const,
      content: [{ type: "text", text: raw }],
    };
  },

  renderMarkdown(node: JSONContent) {
    const text = (node.content ?? []).map((c: any) => c.text ?? "").join("");
    return text || "<!-- -->";
  },
});

// ---------------------------------------------------------------------------
// Block Comment Node
// ---------------------------------------------------------------------------

/**
 * Block node that preserves standalone HTML comments (own line / block level).
 * e.g. `<!-- TODO: add section -->`
 *
 * Block comments are tokenised by marked's default block-HTML rule as
 * `{type: 'html', block: true}`. We intercept them through
 * `markdownTokenName: 'html'` and only claim the token when it looks like a
 * comment. Non-comment HTML tokens fall through to the existing fallback path.
 */
export const HtmlCommentBlock = Node.create({
  name: "htmlCommentBlock",
  group: "block",
  content: "text*",
  marks: "",
  code: true,
  priority: 10,

  markdownTokenName: "html",

  parseHTML() {
    return [{ tag: "div[data-html-comment-block]" }];
  },

  renderHTML() {
    return [
      "div",
      {
        class: "html-comment-node html-comment-block",
        "data-html-comment-block": "",
      },
      0,
    ];
  },

  parseMarkdown(token: any) {
    if (!preserveComments) return [];
    const raw = (token.raw || token.text || "").trim();
    if (!raw.startsWith("<!--") || !raw.endsWith("-->")) return [];
    return {
      type: "htmlCommentBlock" as const,
      content: [{ type: "text", text: raw }],
    };
  },

  renderMarkdown(node: JSONContent) {
    const text = (node.content ?? []).map((c: any) => c.text ?? "").join("");
    // No trailing "\n": the doc already joins blocks with a blank line, so
    // one here wrote two blank lines after every standalone comment.
    return text || "<!-- -->";
  },
});

import type { TipTapPlugin } from "../core/tipTapPlugin";

export const plugin: TipTapPlugin = {
  name: "htmlComment",
  onSettings(message) {
    if (typeof message.preserveHtmlComments === "boolean") {
      setPreserveHtmlComments(message.preserveHtmlComments);
    }
  },
  build(_ctx) {
    return [HtmlCommentInline, HtmlCommentBlock];
  },
};
