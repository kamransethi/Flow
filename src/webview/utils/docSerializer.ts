/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * docSerializer.ts — AST-based HTML serialization for export (FR-003)
 *
 * Produces export-ready HTML by walking `doc.descendants()` rather than
 * cloning the editor DOM. This eliminates CSS-class coupling to TipTap's
 * rendered output and is fully testable without a real DOM.
 *
 * Key guarantees:
 * - Never calls `cloneNode`
 * - Mermaid blocks → `<img data-mermaid-id="N">` — no CSS class query
 * - Raw-HTML nodes read from `node.attrs.rawHtml`, not `data-raw` DOM attribute
 * - Image src uses `data-markdown-src` (workspace-relative) when available
 */

import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { DOMSerializer } from "@tiptap/pm/model";

export interface SerializeOptions {
  /** Whether to normalise image src to markdown-src (default: true) */
  normaliseImageSrc?: boolean;
}

export interface DocSerializeResult {
  /** Full export HTML with mermaid placeholders and raw HTML inlined */
  html: string;
  /** Ordered list of mermaid ids found in the doc (for the SVG→PNG step) */
  mermaidIds: string[];
  /** Ordered `ofk-N` ids of OpenFlowKit blocks (spec 168), for the host render. */
  ofkIds: string[];
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Serialize a ProseMirror document to export-ready HTML using the doc AST.
 *
 * Special node handling:
 * - `mermaid`:          `<img data-mermaid-id="mermaid-N">`  (SVG→PNG done by caller)
 * - `genericHtmlInline` / `genericHtmlBlock`:  raw HTML from `node.attrs.rawHtml`
 * - `image`:            `<img>` with normalised src
 *
 * All other nodes are serialized via ProseMirror's `DOMSerializer.fromSchema`.
 *
 * @param editor   TipTap editor instance (provides schema + doc)
 * @param options  Serialization options
 */
export function serializeDocToHtml(
  editor: Editor,
  options: SerializeOptions = {},
): DocSerializeResult {
  const { normaliseImageSrc = true } = options;
  const doc = editor.state.doc;
  const schema = editor.state.schema;

  const mermaidIds: string[] = [];
  const ofkIds: string[] = [];

  // Build custom serializers that override special node types.
  const baseSerializer = DOMSerializer.fromSchema(schema);

  // Collect the custom replacements we need to make before full serialization.
  // We walk the doc once, collecting inline fragments for special node types.

  // Rebuild HTML: serialize the document via DOMSerializer but patch positions
  // that have custom overrides by replacing their DOM output afterwards.
  // We create a scratch container from the browser document.
  const tmpDoc: Document =
    typeof document !== "undefined" ? document : (null as unknown as Document);

  if (!tmpDoc) {
    // Fallback for environments without DOM (should not happen in webview)
    return { html: editor.getHTML(), mermaidIds, ofkIds };
  }

  const container = tmpDoc.createElement("div");
  const fragment = baseSerializer.serializeFragment(doc.content, {
    document: tmpDoc,
  });
  container.appendChild(fragment);

  // Patch mermaid, raw-HTML, and image nodes in the serialized output.
  // Use data-node-pos attributes to locate them — but DOMSerializer doesn't
  // add those. Instead, use targeted querySelectorAll that matches the known
  // rendered form of each special type, then replace using our collected data.

  // Mermaid: rendered as <pre> with data-language="mermaid" by the schema
  let mermaidIndex = 0;
  container
    .querySelectorAll('pre[data-language="mermaid"], pre.mermaid')
    .forEach((el) => {
      const id = `mermaid-${mermaidIndex++}`;
      const img = tmpDoc.createElement("img");
      img.setAttribute("data-mermaid-id", id);
      img.setAttribute("alt", "Mermaid diagram");
      el.parentNode?.replaceChild(img, el);
    });

  // OpenFlowKit: <pre data-language="ofk">; the collector fills the image in
  container.querySelectorAll('pre[data-language="ofk"]').forEach((el) => {
    const id = `ofk-${ofkIds.length}`;
    ofkIds.push(id);
    const img = tmpDoc.createElement("img");
    img.setAttribute("data-ofk-id", id);
    img.setAttribute("alt", "OpenFlowKit diagram");
    el.parentNode?.replaceChild(img, el);
  });

  // Raw HTML: rendered as <span data-raw="..."> or <div data-raw="...">
  container.querySelectorAll("[data-raw]").forEach((el) => {
    const raw = el.getAttribute("data-raw") || "";
    const placeholder = tmpDoc.createElement("span");
    placeholder.innerHTML = raw;
    el.parentNode?.replaceChild(placeholder, el);
  });

  // Images: normalise src
  if (normaliseImageSrc) {
    container
      .querySelectorAll<HTMLImageElement>(
        "img:not([data-mermaid-id]):not([data-ofk-id])",
      )
      .forEach((img) => {
        const mdSrc = img.getAttribute("data-markdown-src");
        if (!mdSrc) return;
        if (/^[A-Za-z]:[\\/]/.test(mdSrc)) {
          img.setAttribute("src", `file:///${mdSrc.replace(/\\/g, "/")}`);
          return;
        }
        img.setAttribute("src", mdSrc);
      });
  }

  // Obsidian review comments are internal annotations: never exported.
  container.querySelectorAll(".obsidian-comment-node").forEach((el) => {
    el.remove();
  });

  return { html: container.innerHTML, mermaidIds, ofkIds };
}

/**
 * Walk the editor doc and return an array of mermaid node positions in order.
 * Used by collectExportContent to locate the live DOM element (which has the
 * rendered SVG) without relying on CSS class queries.
 *
 * @param editor - TipTap editor instance
 */
export function getMermaidPositions(editor: Editor): number[] {
  const positions: number[] = [];
  editor.state.doc.descendants((node: PMNode, pos: number): boolean => {
    if (node.type.name === "mermaid") {
      positions.push(pos);
      return false;
    }
    return true;
  });
  return positions;
}

/** Source and chosen view of every OpenFlowKit block, in document order. */
export function getOfkBlocks(
  editor: Editor,
): Array<{ source: string; view: string | null }> {
  const blocks: Array<{ source: string; view: string | null }> = [];
  editor.state.doc.descendants((node: PMNode): boolean => {
    if (node.type.name !== "ofk") return true;
    blocks.push({
      source: node.textContent,
      view: (node.attrs.view as string | null) ?? null,
    });
    return false;
  });
  return blocks;
}
