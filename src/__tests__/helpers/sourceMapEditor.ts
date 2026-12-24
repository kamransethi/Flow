/**
 * A fake editor for spec 146 (preserve untouched source) tests.
 *
 * Unlike `makeSyncEditor` (a static document), this one is LOADED through the
 * production load path (`setMarkdownContentWithoutHistory`, the one used on
 * open and on external reload) and can then be EDITED by mutating the JSON
 * the save path reads. The save path (`getEditorMarkdownForSync`) must derive
 * everything else (the original source and its block ranges) from that load.
 */

import type { JSONContent } from "@tiptap/core";
import { setMarkdownContentWithoutHistory } from "../../webview/core/editorExtensions";
import { productionMarkdownPipeline } from "./productionSchema";
import { getEditorMarkdownForSync } from "../../webview/utils/markdownSerialization";

type Node = JSONContent;

export type SourceMapEditor = ReturnType<typeof makeLoadedEditor>;

export function makeLoadedEditor(
  md: string | null,
  opts: { throwOnBlockType?: string } = {},
) {
  const { markdown } = productionMarkdownPipeline();
  let doc: Node = { type: "doc", content: [{ type: "paragraph" }] };
  const serializeCalls: Node[] = [];

  const manager = {
    instance: (markdown as unknown as { instance?: unknown }).instance,
    serialize: (json: JSONContent): string => {
      serializeCalls.push(json);
      const first = json.content?.[0];
      if (opts.throwOnBlockType && first?.type === opts.throwOnBlockType) {
        throw new Error("boom: block serializer failed");
      }
      return markdown.serialize(json);
    },
    parse: (m: string) => markdown.parse(m),
    getMarkdown: () => markdown.serialize(doc),
  };

  const load = (text: string) => {
    doc = markdown.parse(text) as Node;
  };

  const editor = {
    markdown: manager,
    getJSON: () => doc,
    getText: () => textOf(doc),
    isEmpty: false,
    state: { doc: { content: { size: 1 } } },
    // Mirrors what `setMarkdownContentWithoutHistory` drives on a real editor.
    chain() {
      const api = {
        setMeta: () => api,
        setContent: (text: string) => {
          load(text);
          return api;
        },
        run: () => true,
      };
      return api;
    },
    commands: {
      setContent: (text: string) => {
        load(text);
        return true;
      },
    },
  };

  if (md !== null) setMarkdownContentWithoutHistory(editor as never, md);

  return {
    editor,
    serializeCalls,
    /** Reload through the production load path (external change, revert). */
    reload(text: string) {
      setMarkdownContentWithoutHistory(editor as never, text);
    },
    /** Mutate the document the way an edit transaction would. */
    edit(fn: (root: Node) => void) {
      fn(doc);
    },
    save(compression: Record<string, unknown> = {}): string {
      return getEditorMarkdownForSync(editor as never, compression);
    },
    parseBlock: (text: string) => (markdown.parse(text) as Node).content ?? [],
  };
}

export function textOf(n: Node): string {
  return (n.text ?? "") + (n.content ?? []).map(textOf).join("");
}

/** Index of the first top-level block whose plain text contains `needle`. */
export function blockIndex(root: Node, needle: string): number {
  const i = (root.content ?? []).findIndex((b) => textOf(b).includes(needle));
  if (i < 0) throw new Error(`no top-level block contains "${needle}"`);
  return i;
}

/** Replace `from` with `to` inside the first text node that contains it. */
export function replaceWord(root: Node, from: string, to: string): void {
  const walk = (n: Node): boolean => {
    if (typeof n.text === "string" && n.text.includes(from)) {
      n.text = n.text.replace(from, to);
      return true;
    }
    return (n.content ?? []).some(walk);
  };
  if (!walk(root)) throw new Error(`no text node contains "${from}"`);
}

export function paragraph(text: string): Node {
  return { type: "paragraph", content: [{ type: "text", text }] };
}
