/**
 * A minimal editor that exposes the production Markdown pipeline the way
 * `getEditorMarkdownForSync` reads it (`markdown` manager + `getJSON`), so the
 * real save serializer can be exercised in jsdom without mounting a view.
 */

import type { JSONContent } from "@tiptap/core";
import { productionMarkdownPipeline } from "./productionSchema";

export type SyncEditorOptions = {
  /** Make `serialize` throw for any mini-document whose block has this type. */
  throwOnBlockType?: string;
};

export function makeSyncEditor(md: string, opts: SyncEditorOptions = {}) {
  const { markdown } = productionMarkdownPipeline();
  const doc = markdown.parse(md);
  const manager = {
    instance: (markdown as unknown as { instance?: unknown }).instance,
    serialize: (json: JSONContent): string => {
      const first = json.content?.[0];
      if (opts.throwOnBlockType && first?.type === opts.throwOnBlockType) {
        throw new Error("boom: block serializer failed");
      }
      return markdown.serialize(json);
    },
    parse: markdown.parse.bind(markdown),
    getMarkdown: () => markdown.serialize(doc),
  };
  const textOf = (n: JSONContent): string =>
    (n.text ?? "") + (n.content ?? []).map(textOf).join("");
  return {
    editor: {
      markdown: manager,
      getJSON: () => doc,
      getText: () => textOf(doc),
      state: { doc: { content: { size: md.length } } },
    },
    parse: (m: string) => markdown.parse(m),
  };
}
