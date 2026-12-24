/**
 * Arrow keys over blocks that store text but show none of it (review T-11,
 * § 9.3): Mermaid, drawings and other fenced embeds. Their node
 * views have no contentDOM, so ProseMirror's own arrow handling would put an
 * invisible caret inside their hidden source text, or leave the caret stuck
 * (a Mermaid block at the top of the document could not be reached with
 * ArrowUp). Here, an arrow key at the edge of a block selects such a
 * neighbour as a node instead; from there the gap cursor and the default
 * keys move on.
 */

import { Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import type { EditorState, Selection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import type { TipTapPlugin } from "../core/tipTapPlugin";

export type ArrowDirection = "up" | "down" | "left" | "right";

/** Whether `node` at `pos` is a textblock that shows no editable text. */
export type OpaqueBlockTest = (node: ProseMirrorNode, pos: number) => boolean;

/**
 * The node selection an arrow key should make, or null to leave the key to
 * the default handlers. `atEdge` says whether a caret sits at the edge of its
 * textblock in that direction (`view.endOfTextblock`).
 */
export function opaqueBlockArrowTarget(
  state: EditorState,
  dir: ArrowDirection,
  atEdge: boolean,
  isOpaque: OpaqueBlockTest,
): Selection | null {
  const { selection, doc } = state;
  const forward = dir === "down" || dir === "right";
  let boundary: number;

  if (selection instanceof NodeSelection && selection.node.isBlock) {
    boundary = forward ? selection.to : selection.from;
  } else if (
    selection instanceof TextSelection &&
    selection.empty &&
    selection.$from.depth > 0 &&
    atEdge
  ) {
    boundary = forward ? selection.$from.after() : selection.$from.before();
  } else {
    return null;
  }

  const $boundary = doc.resolve(boundary);
  const neighbour = forward ? $boundary.nodeAfter : $boundary.nodeBefore;
  if (!neighbour || !neighbour.isTextblock) return null;
  const pos = forward ? boundary : boundary - neighbour.nodeSize;
  if (!isOpaque(neighbour, pos)) return null;
  return NodeSelection.create(doc, pos);
}

/**
 * A textblock rendered without a contentDOM: ProseMirror marks such a node
 * view's root `contenteditable="false"`.
 */
function domIsOpaque(view: EditorView): OpaqueBlockTest {
  return (_node, pos) => {
    const dom = view.nodeDOM(pos);
    return (
      dom instanceof HTMLElement &&
      dom.getAttribute("contenteditable") === "false"
    );
  };
}

export const BlockArrowNav = Extension.create({
  name: "blockArrowNav",

  // Ahead of the gap cursor and the core keymap, which would otherwise move
  // into the hidden text first.
  priority: 101,

  addKeyboardShortcuts() {
    const arrow = (dir: ArrowDirection) => (): boolean => {
      const { state, view } = this.editor;
      const target = opaqueBlockArrowTarget(
        state,
        dir,
        view.endOfTextblock(dir),
        domIsOpaque(view),
      );
      if (!target) return false;
      view.dispatch(state.tr.setSelection(target).scrollIntoView());
      return true;
    };
    return {
      ArrowUp: arrow("up"),
      ArrowDown: arrow("down"),
      ArrowLeft: arrow("left"),
      ArrowRight: arrow("right"),
    };
  },
});

export const plugin: TipTapPlugin = {
  name: "blockArrowNav",
  build(_ctx) {
    return BlockArrowNav;
  },
};
