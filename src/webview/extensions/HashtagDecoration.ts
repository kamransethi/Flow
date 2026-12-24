/**
 * HashtagDecoration Extension
 *
 * ProseMirror decoration plugin that highlights inline #hashtags with a badge
 * style and a `data-hashtag` attribute used by the hover-preview handler.
 *
 * Decorations are rebuilt on every document change. Code blocks, frontmatter,
 * inline code marks, and link marks (URLs) are skipped.
 */

import { Decoration, Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

const SKIP_NODES = new Set([
  "codeBlock",
  "htmlComment",
  "htmlCommentInline",
  "obsidianCommentInline",
  "obsidianCommentBlock",
  "mermaid",
  "ofk",
  "drawio",
]);

// Matches #tag: # not preceded by a word char, tag starts with a letter.
// This avoids matching CSS hex colors like #1a2b3c (start digit → no match)
// and anchors inside URL text (usually in link marks, which are skipped).
const TAG_RE = /(?<![a-zA-Z0-9_])#([a-zA-ZÀ-ž][a-zA-ZÀ-ž0-9_/-]*)/g;

function buildDecorations(doc: ProseMirrorNode): Decoration[] {
  const decos: Decoration[] = [];

  doc.descendants((node, pos) => {
    if (SKIP_NODES.has(node.type.name)) return false;
    if (!node.isText || !node.text) return true;
    if (node.marks.some((m) => m.type.name === "code")) return true;
    if (node.marks.some((m) => m.type.name === "link")) return true;

    TAG_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = TAG_RE.exec(node.text)) !== null) {
      const from = pos + m.index;
      const to = from + m[0].length;
      decos.push(
        Decoration.Inline(from, to, {
          class: "hashtag",
          "data-hashtag": m[1],
        }),
      );
    }

    return true;
  });

  return decos;
}

export const HashtagDecoration = Extension.create({
  name: "hashtagDecoration",

  addDecorations() {
    return {
      update: "changedRanges",
      create: ({ state }) => buildDecorations(state.doc),
      createInRange: ({ state, from, to }) =>
        buildDecorations(state.doc).filter(
          (decoration) => decoration.anchor >= from && decoration.anchor < to,
        ),
    };
  },
});

import type { TipTapPlugin } from "../core/tipTapPlugin";

export const plugin: TipTapPlugin = {
  name: "hashtagDecoration",
  build(_ctx) {
    return HashtagDecoration;
  },
};
