import { Extension, Node, JSONContent } from "@tiptap/core";
import { rawHtmlTablesKept } from "../utils/rawHtmlTables";

// List of block-level tags that should NOT be captured by the generic inline mark
const KNOWN_BLOCK_TAGS = [
  "div",
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "li",
  "table",
  "tr",
  "td",
  "th",
  "tbody",
  "thead",
  "blockquote",
  "pre",
  "hr",
  "br",
];

/**
 * The raw HTML an atom keeps for a parsed element. @tiptap/markdown merges
 * `<sup>2</sup>` into one HTML token and parses it through these rules, so
 * keeping only the open tag dropped the element's text and closing tag on
 * every save. An element with no children keeps just its open tag, so an
 * unclosed `<sup>` in the source is not saved with an invented `</sup>`.
 */
function rawHtmlOf(element: HTMLElement): string {
  return element.childNodes.length > 0
    ? element.outerHTML
    : element.outerHTML.split(">")[0] + ">";
}

/**
 * An extension that preserves arbitrary inline HTML tags
 */
export const GenericHTMLInline = Node.create({
  name: "genericHtmlInline",
  group: "inline",
  inline: true,
  atom: true, // It is a leaf node holding the raw html tag string
  priority: 1,

  addAttributes() {
    return {
      rawHtml: { default: "" },
    };
  },

  parseHTML() {
    return [
      {
        tag: "*",
        getAttrs: (element) => {
          if (typeof element === "string") return false;
          if (!(element instanceof HTMLElement)) return false;

          const tag = element.tagName.toLowerCase();
          if (KNOWN_BLOCK_TAGS.includes(tag) || tag === "br") return false;

          // Ignore <span style="color: ..."> so the TextColor extension can handle it
          if (tag === "span" && element.style.color) return false;

          return { rawHtml: rawHtmlOf(element) };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    // We render it as a span marking the tag, so the user can see it in the editor!
    return [
      "span",
      { class: "raw-html-tag", "data-raw": HTMLAttributes.rawHtml },
      HTMLAttributes.rawHtml,
    ];
  },

  // This is required for @tiptap/markdown to ingest raw HTML tokens
  parseMarkdown() {
    return {
      node: "genericHtmlInline",
      getAttributes: (tok: any) => {
        if (tok.type !== "html") return false;

        const raw = tok.raw || tok.text || "";
        if (raw.toLowerCase().startsWith("<br")) return false;

        // Ignore <span style="color: ..."> and closing </span> used for colors
        const isColorSpan = /<span\s+style="color:/i.test(raw);
        if (isColorSpan) return false;

        // Optionally ignore mark if we handled it in parser
        return { rawHtml: raw };
      },
    };
  },

  renderMarkdown(node: JSONContent) {
    return node.attrs?.rawHtml || "";
  },
});

/**
 * An extension that preserves arbitrary block-level HTML tags
 */
export const GenericHTMLBlock = Node.create({
  name: "genericHtmlBlock",
  group: "block",
  atom: true, // Leaf node holding raw html
  priority: 1,

  addAttributes() {
    return {
      rawHtml: { default: "" },
    };
  },

  parseHTML() {
    return [
      {
        tag: "*",
        getAttrs: (element) => {
          if (typeof element === "string") return false;
          if (!(element instanceof HTMLElement)) return false;

          const tag = element.tagName.toLowerCase();
          if (!KNOWN_BLOCK_TAGS.includes(tag) && tag !== "div") return false;

          return { rawHtml: rawHtmlOf(element) };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      {
        class: "raw-html-tag block-raw-html",
        "data-raw": HTMLAttributes.rawHtml,
      },
      HTMLAttributes.rawHtml,
    ];
  },

  // Block HTML tokens from markdown reach every "html" handler before the
  // DOM fallback. This one claims raw HTML tables and keeps them verbatim:
  // the DOM fallback turned `<table class=… colspan=…>` into an editable GFM
  // table, dropping every attribute and inventing an empty header row on save.
  // Only the markdown path is claimed, so the editor's own table copy/paste
  // (clipboard HTML) still produces an editable table.
  markdownTokenName: "html",

  parseMarkdown(token: {
    type?: string;
    block?: boolean;
    raw?: string;
    text?: string;
  }) {
    if (!rawHtmlTablesKept() || token.type !== "html" || !token.block)
      return [];
    const raw = (token.raw ?? token.text ?? "").trim();
    if (!/^<table[\s>]/i.test(raw)) return [];
    return { type: "genericHtmlBlock", attrs: { rawHtml: raw } };
  },

  // No trailing "\n": the document serializer already separates blocks, so
  // one here added a blank line after every raw block on each save.
  renderMarkdown(node: JSONContent) {
    return node.attrs?.rawHtml || "";
  },
});

/**
 * Block `<details>` … `</details>` kept verbatim as one raw-HTML atom.
 *
 * Marked ends an HTML block at the first blank line, so
 * `<details>\n<summary>…</summary>\n\nBody\n\n</details>` arrived as three
 * tokens; the DOM fallback auto-closed the first, and save wrote the body
 * *after* an empty `</details>`. This block tokenizer claims the whole element
 * (nested `<details>` included) so it round-trips byte-for-byte. An unclosed
 * `<details>` is left to the default HTML handling.
 */
const DETAILS_OPEN_RE = /^ {0,3}<details(?=[\s>])/i;
const DETAILS_TAG_RE = /<(\/?)details(?=[\s>])[^>]*>/gi;

function tokenizeDetailsBlock(
  src: string,
): { type: "htmlDetails"; raw: string; text: string } | undefined {
  if (!DETAILS_OPEN_RE.test(src)) return undefined;
  let depth = 0;
  for (const match of src.matchAll(DETAILS_TAG_RE)) {
    depth += match[1] ? -1 : 1;
    if (depth !== 0) continue;
    const closeEnd = (match.index ?? 0) + match[0].length;
    const lineEnd = src.indexOf("\n", closeEnd);
    const raw = lineEnd === -1 ? src : src.slice(0, lineEnd + 1);
    return { type: "htmlDetails", raw, text: raw.replace(/\s+$/, "") };
  }
  return undefined;
}

export const HtmlDetailsBlock = Extension.create({
  name: "htmlDetailsBlock",

  markdownTokenName: "htmlDetails",

  markdownTokenizer: {
    name: "htmlDetails",
    level: "block",
    start: (src: string) => src.search(/^ {0,3}<details(?=[\s>])/im),
    tokenize: tokenizeDetailsBlock,
  },

  // Lands as the existing raw-HTML block node, so the export walkers and
  // the document-model parity contract need no new node type.
  parseMarkdown(token: { text?: string }) {
    return { type: "genericHtmlBlock", attrs: { rawHtml: token.text ?? "" } };
  },
});

import type { TipTapPlugin } from "../core/tipTapPlugin";

export const plugin: TipTapPlugin = {
  name: "htmlPreservation",
  build(_ctx) {
    return [GenericHTMLInline, GenericHTMLBlock, HtmlDetailsBlock];
  },
};
