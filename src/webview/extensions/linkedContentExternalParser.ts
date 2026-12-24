// src/webview/extensions/linkedContentExternalParser.ts
//
// IMPORTANT: This extension uses markdownTokenName:"paragraph" so it can intercept
// standalone linked-content paragraph tokens during parsing (higher priority than Paragraph).
//
// It MUST also declare renderMarkdown, because @tiptap/markdown's getHandlerForToken(type)
// checks the parse-side registry (keyed by markdownTokenName) BEFORE the render-side
// nodeTypeRegistry. Without renderMarkdown, this extension would shadow the real Paragraph
// handler during serialization, causing all paragraph content (including list-item text) to
// be lost — producing "- " bullets with no text.
//
// The renderMarkdown here is a faithful copy of Paragraph's renderMarkdown so that any
// paragraph node that reaches this handler is correctly serialized.
import { Extension } from "@tiptap/core";
import { getRendererByExtension } from "./contentRenderers";

const STANDALONE_LINK_RE = /^(!?)\[([^\]]*)\]\(([^)]+)\)\s*$/;

/** Extensions that stay ordinary inline images (`.drawio.svg` included). */
export const ORDINARY_IMAGE_EXTENSIONS: ReadonlySet<string> = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".svg",
  ".bmp",
  ".ico",
  ".avif",
  ".tif",
  ".tiff",
]);

export interface ExtractedLinkedContent {
  name: string;
  filePath: string;
  format: string;
  /** True for image syntax `![alt](path)`; preserved when saving. */
  image: boolean;
}

/**
 * Lower-cased extension used for previewable linked content. `.openflow.json`
 * is one extension, so it is checked before the last-dot rule.
 */
export function previewableFileExtension(filePath: string): string | null {
  const clean = filePath.trim().split("#")[0].split("?")[0].toLowerCase();
  if (clean.endsWith(".openflow.json")) return ".openflow.json";
  const match = clean.match(/(\.[^./]+)$/);
  return match ? match[1] : null;
}

/**
 * A standalone paragraph becomes linked content only for image syntax
 * `![alt](path.ext)` whose extension has a content renderer. `[text](path)`
 * is always an ordinary Markdown link — even on its own line.
 */
export function extractLinkedContentFromParagraph(
  raw: string,
): ExtractedLinkedContent | null {
  const lines = raw.replace(/\s+$/, "").split("\n").filter(Boolean);
  if (lines.length !== 1) return null;
  const match = lines[0].match(STANDALONE_LINK_RE);
  if (!match) return null;
  if (match[1] !== "!") return null;
  const name = match[2];
  const filePath = match[3];
  const ext = previewableFileExtension(filePath);
  if (!ext || ORDINARY_IMAGE_EXTENSIONS.has(ext)) return null;
  const renderer = getRendererByExtension(ext);
  if (!renderer) return null;
  return { name, filePath, format: renderer.format, image: true };
}

export const LinkedContentExternalParser = Extension.create({
  name: "linkedContentExternalParser",
  priority: 1060,

  markdownTokenName: "paragraph",

  parseMarkdown: (token: any, helpers: any) => {
    if (token.type !== "paragraph") return [];
    const raw =
      typeof token.raw === "string"
        ? token.raw
        : typeof token.text === "string"
          ? token.text
          : "";
    const result = extractLinkedContentFromParagraph(raw);
    if (!result) return [];
    return helpers.createNode(
      "linkedContent",
      {
        format: result.format,
        mode: "external",
        filePath: result.filePath,
        name: result.name,
        linkStyle: "image",
      },
      [],
    );
  },

  renderMarkdown: (node: any, helpers: any) => {
    const content = Array.isArray(node.content) ? node.content : [];
    if (content.length === 0) return "";
    return helpers.renderChildren(content);
  },
});

import type { TipTapPlugin } from "../core/tipTapPlugin";

export const plugin: TipTapPlugin = {
  name: "linkedContentExternalParser",
  build(_ctx) {
    return LinkedContentExternalParser;
  },
};
