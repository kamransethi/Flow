/**
 * BlockGapIndicator — ProseMirror decoration plugin.
 *
 * Renders a clickable horizontal line between adjacent block nodes
 * (blockquote, table, codeBlock, etc.) where no paragraph exists.
 * Clicking the indicator inserts an empty paragraph at that position
 * so users can type between blocks. Arrow-key navigation also works
 * via Gapcursor.
 *
 * The widget is zero-height (no layout space); its 24px hit area is an
 * absolutely positioned overlay centred on the gap, invisible until
 * hovered — then a thin accent line appears with an `add` codicon.
 */

import { Decoration, Extension } from "@tiptap/core";
import { Selection } from "@tiptap/pm/state";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { createIcon } from "../core/uiDomButtons";

const BLOCK_TYPES = new Set([
  "blockquote",
  "table",
  "codeBlock",
  "mermaid",
  "ofk",
  "excalidraw",
  "spreadsheet",
  "githubAlert",
]);

function isGapCandidate(node: ProseMirrorNode): boolean {
  return BLOCK_TYPES.has(node.type.name);
}

function buildGapDecorations(doc: ProseMirrorNode): Decoration[] {
  const decos: Decoration[] = [];

  doc.forEach((node, offset, index) => {
    if (index === 0) return;
    const prev = doc.child(index - 1);

    if (!isGapCandidate(prev) && !isGapCandidate(node)) return;
    if (prev.type.name === "paragraph" || node.type.name === "paragraph")
      return;

    const pos = offset;
    const widget = Decoration.Widget(
      pos,
      (view, getPos) => {
        const el = document.createElement("div");
        el.className = "block-gap-indicator";
        el.setAttribute("aria-label", "Insert paragraph between blocks");
        el.setAttribute("role", "button");
        // Zero-height widget; the hit area is an overlay centred on the gap
        // so the indicator adds no vertical space between blocks.
        const hit = document.createElement("span");
        hit.className = "block-gap-hit";
        const plus = document.createElement("span");
        plus.className = "block-gap-plus";
        plus.appendChild(createIcon("add", 16));
        hit.appendChild(plus);
        el.appendChild(hit);
        el.addEventListener("mousedown", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const insertionPos = getPos();
          if (insertionPos === undefined) return;
          const { tr } = view.state;
          const paragraphType = view.state.schema.nodes.paragraph;
          tr.insert(insertionPos, paragraphType.create());
          tr.setSelection(Selection.near(tr.doc.resolve(insertionPos + 1)));
          view.dispatch(tr);
          view.focus();
        });
        return el;
      },
      { key: `block-gap-${pos}`, side: -1 },
    );

    decos.push(widget);
  });

  return decos;
}

export const BlockGapIndicator = Extension.create({
  name: "blockGapIndicator",

  addDecorations() {
    return {
      create: ({ state }) => buildGapDecorations(state.doc),
    };
  },
});

import type { TipTapPlugin } from "../core/tipTapPlugin";

export const plugin: TipTapPlugin = {
  name: "blockGapIndicator",
  build(_ctx) {
    return BlockGapIndicator;
  },
};
