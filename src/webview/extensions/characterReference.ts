/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import { Mark } from "@tiptap/core";
import type { TipTapPlugin } from "../core/tipTapPlugin";
import {
  CHARACTER_REFERENCE_MARK,
  readCharacterReference,
} from "../utils/markdownEscaper";

/**
 * Character references in the source (`&lt;`, `&amp;`, `&copy;`, `&#169;`,
 * spec 135, ADR 0005). The editor shows the decoded character, like any
 * CommonMark renderer, and the text carries this mark with the source form
 * so the save writes the reference back as it was read (the escaper in
 * `markdownEscaper.ts` reads the mark). Text typed next to it does not take
 * the mark (`inclusive: false`); typed text that looks like a reference is
 * escaped (`\&copy;`) so it stays literal.
 *
 * The mark renders no delimiters in Markdown and a bare `<span>` in HTML, so
 * exports and copy as HTML see the decoded character.
 */
export const CharacterReference = Mark.create({
  name: CHARACTER_REFERENCE_MARK,
  inclusive: false,
  spanning: false,

  addAttributes() {
    return {
      raw: {
        default: null,
        parseHTML: (element: HTMLElement) =>
          element.getAttribute("data-character-reference"),
        renderHTML: (attributes: { raw?: string | null }) =>
          attributes.raw ? { "data-character-reference": attributes.raw } : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-character-reference]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["span", HTMLAttributes, 0];
  },

  markdownTokenName: "characterReference",
  markdownTokenizer: {
    name: "characterReference",
    level: "inline" as const,
    start: (src: string) => src.search(/&(?:#|[A-Za-z])/),
    tokenize(src: string) {
      const ref = readCharacterReference(src);
      if (!ref) return undefined;
      return { type: "characterReference", raw: ref.raw, text: ref.text };
    },
  },
  parseMarkdown(token: { raw?: string; text?: string }) {
    return {
      mark: CHARACTER_REFERENCE_MARK,
      attrs: { raw: token.raw },
      content: [{ type: "text", text: token.text ?? "" }],
    };
  },
  renderMarkdown(node, helpers) {
    return helpers.renderChildren(node);
  },
});

export const plugin: TipTapPlugin = {
  name: "characterReference",
  build() {
    return CharacterReference;
  },
};
