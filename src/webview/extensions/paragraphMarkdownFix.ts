/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import { Extension } from "@tiptap/core";

/**
 * Keeps an image-only markdown paragraph wrapped in a paragraph node.
 *
 * `@tiptap/extension-paragraph`'s `parseMarkdown` special-cases a paragraph
 * whose only inline token is an image: it unwraps the paragraph and returns the
 * image parsed as a *block* element. That is correct for
 * `@tiptap/extension-image` (block-level), but `CustomImage` here is
 * deliberately `inline: true, group: "inline"` so images live inside paragraphs
 * like other inline content (see customImage.ts).
 *
 * The unwrapped result therefore puts an inline node where the schema requires
 * a block, producing trees such as:
 *
 *   listItem > [paragraph, image]   ← violates `(paragraph | heading) block*`
 *
 * This breaks any markdown with an image on its own line inside a container —
 * the common "step text, then screenshot" shape of documentation pasted from a
 * web page. On paste, TipTap's `insertContentAt` calls `node.check()` and the
 * resulting uncaught `RangeError: Invalid content for node listItem` tears down
 * the webview; on file open, `setContent` silently installs a schema-invalid
 * document instead.
 *
 * Implemented as a higher-priority `paragraph` token interceptor rather than a
 * `Paragraph.extend()`, following LinkedContentExternalParser: it handles only
 * the image-only shape and returns `[]` for everything else, which makes
 * MarkdownManager fall through to the real Paragraph handler. That keeps the
 * upstream paragraph parsing (empty-paragraph markers, inline marks, …) as the
 * single source of truth instead of reimplementing or reaching into it.
 */
export const ParagraphMarkdownFix = Extension.create({
  name: "paragraphMarkdownFix",

  // Below LinkedContentExternalParser (1060) so standalone linked-content
  // paragraphs still win, above Paragraph (1000) so this sees the token first.
  priority: 1050,

  markdownTokenName: "paragraph",

  parseMarkdown: (token: any, helpers: any) => {
    if (token.type !== "paragraph") return [];

    const tokens = Array.isArray(token.tokens) ? token.tokens : [];
    if (tokens.length !== 1 || tokens[0]?.type !== "image") return [];

    return {
      type: "paragraph",
      content: helpers.parseInline(tokens),
    };
  },

  // Required for the same reason LinkedContentExternalParser declares it:
  // `getHandlerForToken("paragraph")` consults the parse registry (keyed by
  // markdownTokenName) before the render-side nodeTypeRegistry, so a
  // paragraph-token handler without a renderMarkdown can shadow the real
  // Paragraph renderer and drop paragraph content during serialization.
  renderMarkdown: (node: any, helpers: any) => {
    const content = Array.isArray(node.content) ? node.content : [];
    if (content.length === 0) return "";
    return helpers.renderChildren(content);
  },
});

import type { TipTapPlugin } from "../core/tipTapPlugin";

export const plugin: TipTapPlugin = {
  name: "paragraphMarkdownFix",
  build(_ctx) {
    return ParagraphMarkdownFix;
  },
};
