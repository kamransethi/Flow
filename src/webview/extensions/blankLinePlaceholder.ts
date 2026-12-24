/**
 * BlankLinePlaceholder TipTap extension.
 *
 * Preserves intentional blank lines through edit → serialize round-trips.
 *
 * Problem:
 *   @tiptap/markdown parses markdown `space` tokens (runs of blank lines) but
 *   discards them, so `para1\n\n\n\npara2` (2 blank lines) collapses to the
 *   same document state as `para1\n\npara2` (1 blank line).
 *
 * Solution:
 *   This extension intercepts `space` tokens with 3+ newlines (= 2+ blank lines)
 *   and stores each EXTRA blank line as an invisible placeholder node.
 *   During serialization, the placeholder nodes emit the correct number of `\n`
 *   characters, restoring the original blank line count.
 *
 *   1 blank line between blocks (= `\n\n`) is the markdown default — not stored.
 *   2+ blank lines: each extra blank line beyond the first is stored as one node.
 *
 * Visual rendering:
 *   The placeholder renders as a zero-height, zero-margin paragraph so it is
 *   invisible in the editor but occupies a ProseMirror node position.
 */

import { Node, type JSONContent } from "@tiptap/core";

export interface BlankLinePlaceholderOptions {
  /** Extra blank lines per node (default 1). Always 1 for the current implementation. */
  blankCount?: number;
}

export const BlankLinePlaceholder = Node.create<BlankLinePlaceholderOptions>({
  name: "blankLinePlaceholder",
  group: "block",
  atom: true,
  selectable: false,
  draggable: false,
  priority: 1000,

  addOptions() {
    return { blankCount: 1 };
  },

  addAttributes() {
    return {
      blankCount: {
        default: 1,
        parseHTML: (el) => {
          const v = (el as HTMLElement).getAttribute("data-blank-count");
          return v ? parseInt(v, 10) : 1;
        },
        renderHTML: (attrs) => ({
          "data-blank-count": String(attrs.blankCount ?? 1),
        }),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "p[data-flow-blank]",
        getAttrs: (element) => {
          if (typeof element === "string") return false;
          const el = element as HTMLElement;
          return {
            blankCount: parseInt(
              el.getAttribute("data-blank-count") ?? "1",
              10,
            ),
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "p",
      {
        "data-flow-blank": "",
        "data-blank-count": String(HTMLAttributes["data-blank-count"] ?? 1),
        style:
          "height: 0; min-height: 0; margin: 0; padding: 0; overflow: hidden;",
        "aria-hidden": "true",
      },
    ];
  },

  markdownTokenName: "space",

  parseMarkdown(token: { type?: string; raw?: string; text?: string }) {
    if (token.type !== "space") return [];
    const raw = token.raw ?? token.text ?? "";
    const newlineCount = (raw.match(/\n/g) ?? []).length;
    // \n\n = 1 blank line (standard paragraph separator) → skip
    // \n\n\n = 2 blank lines → 1 extra → 1 placeholder node
    const extraBlanks = newlineCount - 2;
    if (extraBlanks <= 0) return [];
    return Array.from({ length: extraBlanks }, () => ({
      type: "blankLinePlaceholder" as const,
      attrs: { blankCount: 1 },
    }));
  },

  renderMarkdown(node: JSONContent) {
    const count = (node.attrs?.blankCount as number | undefined) ?? 1;
    // Each placeholder represents 1 extra blank line = 1 extra \n
    // (the standard \n\n is provided by the serializer between blocks)
    return "\n".repeat(Math.max(1, count));
  },
});

import type { TipTapPlugin } from "../core/tipTapPlugin";

export const plugin: TipTapPlugin = {
  name: "blankLinePlaceholder",
  build(_ctx) {
    return BlankLinePlaceholder;
  },
};

/**
 * Given a raw markdown string, inject blank-line placeholder HTML for all
 * runs of 3+ consecutive newlines so TipTap's HTML parser can round-trip them.
 *
 * This is used when loading content via `contentType: 'html'` as an alternative
 * to the markdown parseMarkdown() path.
 */
export function injectBlankLinePlaceholders(markdown: string): string {
  return markdown.replace(/(\n{3,})/g, (match) => {
    const extraBlanks = match.length - 2;
    const placeholders = Array.from(
      { length: extraBlanks },
      () =>
        '<p data-flow-blank data-blank-count="1" style="height:0;min-height:0;margin:0;padding:0;overflow:hidden;" aria-hidden="true"></p>',
    ).join("\n");
    return `\n\n${placeholders}\n\n`;
  });
}
