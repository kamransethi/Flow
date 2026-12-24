/**
 * Markdown typing shortcuts the stock extensions don't cover (T-21):
 *
 * - `1) ` at the start of a line starts an ordered list (like `1. `), keeping
 *   the typed start number.
 * - A complete `[text](url)` turns into linked text as its closing `)` is
 *   typed, when the url passes the same validation as autolinking.
 *
 * TipTap's input-rule runner already skips code blocks and inline code.
 */

import { Extension, InputRule, wrappingInputRule } from "@tiptap/core";
import type { MarkType } from "@tiptap/pm/model";
import { shouldAutoLink } from "../utils/linkValidation";
import type { TipTapPlugin } from "../core/tipTapPlugin";

const ORDERED_LIST_PAREN_REGEX = /^(\d+)\)\s$/;

/**
 * `[text](url)` at the caret. The leading group keeps `![alt](src)` (image
 * syntax) and an escaped `\[` from matching.
 */
const MARKDOWN_LINK_REGEX = /(^|[^!\\])\[([^[\]\n]+)\]\(([^()\s]+)\)$/;

const UNSAFE_SCHEME = /^\s*(javascript|vbscript|data):/i;

function isTypedLinkHrefAllowed(href: string): boolean {
  return !UNSAFE_SCHEME.test(href) && shouldAutoLink(href);
}

function markdownLinkInputRule(linkType: MarkType): InputRule {
  return new InputRule({
    find: MARKDOWN_LINK_REGEX,
    handler: ({ state, range, match }) => {
      const [, prefix = "", text = "", href = ""] = match;
      if (!text.trim() || !isTypedLinkHrefAllowed(href)) {
        return null;
      }

      const from = range.from + prefix.length;
      const { tr } = state;
      const marks = state.doc.resolve(from).marks();
      tr.replaceWith(
        from,
        range.to,
        state.schema.text(text, [
          ...marks.filter((mark) => mark.type !== linkType),
          linkType.create({ href }),
        ]),
      );
      // Text typed next must not extend the link.
      tr.removeStoredMark(linkType);
      return undefined;
    },
  });
}

export const MarkdownInputRules = Extension.create({
  name: "markdownInputRules",

  addInputRules() {
    const { nodes, marks } = this.editor.schema;
    const rules: InputRule[] = [];

    if (nodes.orderedList) {
      rules.push(
        wrappingInputRule({
          find: ORDERED_LIST_PAREN_REGEX,
          type: nodes.orderedList,
          getAttributes: (match) => ({ start: Number(match[1]) }),
          joinPredicate: (match, node) =>
            node.childCount + Number(node.attrs.start) === Number(match[1]),
        }),
      );
    }

    if (marks.link) {
      rules.push(markdownLinkInputRule(marks.link));
    }

    return rules;
  },
});

export const plugin: TipTapPlugin = {
  name: "markdownInputRules",
  build(_ctx) {
    return MarkdownInputRules;
  },
};
