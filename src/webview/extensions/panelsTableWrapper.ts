/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * Parses the `::: panels` fence around an ordinary GFM table, stamping
 * `displayMode: "panels"` onto the resulting table node. Contributes no
 * schema node of its own and no renderMarkdown — serialization back to
 * the fenced form is handled by the Table extension's own renderMarkdown
 * (see editorExtensions.ts), since only a real node in the document can
 * own that side of the round-trip.
 */

import { Extension } from "@tiptap/core";
import type {
  JSONContent,
  MarkdownLexerConfiguration,
  MarkdownParseHelpers,
  MarkdownToken,
} from "@tiptap/core";
import { matchContainerFence } from "../utils/containerFence";
import { extractPanelIcons } from "../utils/panelCellIcon";
import type { TipTapPlugin } from "../core/tipTapPlugin";

type PanelsTableWrapperToken = MarkdownToken & {
  tokens?: MarkdownToken[];
};

export const PanelsTableWrapper = Extension.create({
  name: "panelsTableWrapper",

  markdownTokenizer: {
    name: "panelsTableWrapper",
    level: "block" as const,
    start: (src: string) => src.search(/^::: ?panels\b/m),
    tokenize(
      src: string,
      _tokens: MarkdownToken[],
      helper: MarkdownLexerConfiguration,
    ) {
      const match = matchContainerFence(src, "panels");
      if (!match) return undefined;
      return {
        type: "panelsTableWrapper",
        raw: match.raw,
        tokens: helper.blockTokens(match.inner),
      };
    },
  },

  parseMarkdown(token: PanelsTableWrapperToken, helpers: MarkdownParseHelpers) {
    if (token.type !== "panelsTableWrapper") return [];
    const children = helpers.parseChildren(token.tokens ?? []);
    const tableNode = children.find(
      (child: JSONContent) => child.type === "table",
    );
    if (!tableNode) return [];
    return {
      ...extractPanelIcons(tableNode),
      attrs: { ...(tableNode.attrs ?? {}), displayMode: "panels" },
    };
  },
});

export const plugin: TipTapPlugin = {
  name: "panelsTableWrapper",
  build(_ctx) {
    return PanelsTableWrapper;
  },
};
