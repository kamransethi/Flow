/**
 * ListItem that keeps a leading heading (`- ## Title`).
 *
 * TipTap 3.32's list item importer turns a first-token heading into a plain
 * paragraph, which drops the `##` on save. The content model below allows a
 * heading as the item's leading block, so the heading is kept as written.
 * Every other item goes through TipTap's own importer.
 */

import { ListItem } from "@tiptap/extension-list";

type Token = { type?: string; depth?: number; tokens?: Token[] };

/** Built on use, so importing this file needs no TipTap runtime. */
export const listItemWithHeading = () =>
  ListItem.extend({
    content: "(paragraph | heading) block*",

    parseMarkdown(token, helpers) {
      const [first, ...rest] = (token as Token).tokens ?? [];
      if (token.type === "list_item" && first?.type === "heading") {
        const parseBlocks = helpers.parseBlockChildren ?? helpers.parseChildren;
        return {
          type: "listItem",
          content: [
            {
              type: "heading",
              attrs: { level: first.depth },
              content: helpers.parseInline(first.tokens ?? []),
            },
            ...(rest.length > 0 ? parseBlocks(rest) : []),
          ],
        };
      }
      return ListItem.config.parseMarkdown?.call(this, token, helpers) ?? [];
    },
  });
