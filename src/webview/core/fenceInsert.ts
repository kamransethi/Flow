/**
 * Fenced-block inserts with a safe focus/selection landing spot (spec 252).
 * Slash, block-menu, toolbar and palette diagram inserts all run through
 * here via their editor commands.
 */

import type { Content, Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { emitExtensionEvent } from "./extensionEventBus";
import { diagramTextNodeTypes } from "../../shared/diagramFormats";

/**
 * Node types whose NodeView is a card with no editable contentDOM. A
 * selection left inside one cannot be represented in the DOM, collapses to
 * the document top, and the next keystrokes edit the first block (spec 252,
 * RC P1). Text diagrams additionally open their inline source editor.
 */
const TEXT_DIAGRAM_NODE_TYPES = new Set(diagramTextNodeTypes());
const CARD_NODE_TYPES = new Set([...TEXT_DIAGRAM_NODE_TYPES, "linkedContent"]);

/**
 * Inserts a fenced block and lands focus/selection somewhere safe: inside
 * the block when its content is editable (plain code), otherwise in the
 * paragraph after it (created when the next block is not an empty
 * paragraph). Text diagrams then open their inline source editor focused
 * with the template selected, so typing edits the diagram.
 */
function settleAfterCard(
  tr: import("@tiptap/pm/state").Transaction,
  state: import("@tiptap/pm/state").EditorState,
): { cardPos: number | null; cardType: string } {
  let cardPos: number | null = null;
  let cardType = "";
  const $from = tr.selection.$from;
  for (let depth = $from.depth; depth >= 1; depth--) {
    const type = $from.node(depth).type.name;
    if (!CARD_NODE_TYPES.has(type)) continue;
    const pos = $from.before(depth);
    const node = tr.doc.nodeAt(pos);
    if (!node) return { cardPos, cardType };
    cardPos = pos;
    cardType = type;
    const after = pos + node.nodeSize;
    if (depth === 1) {
      const next = tr.doc.nodeAt(after);
      if (next?.type.name === "paragraph" && next.content.size === 0) {
        tr.setSelection(TextSelection.create(tr.doc, after + 1));
      } else if (state.schema.nodes.paragraph) {
        tr.insert(after, state.schema.nodes.paragraph.create());
        tr.setSelection(TextSelection.create(tr.doc, after + 1));
      }
    } else {
      // Nested (list/quote/table): nearest text position after the card.
      const $after = tr.doc.resolve(Math.min(after, tr.doc.content.size));
      tr.setSelection(TextSelection.near($after, 1));
    }
    return { cardPos, cardType };
  }
  return { cardPos, cardType };
}

/**
 * Inserts arbitrary block content and lands focus/selection somewhere safe
 * (spec 252/276): inside an editable block, otherwise in the paragraph after
 * a card node (created when needed). One transaction, so one undo removes the
 * insert and any paragraph added after it together.
 */
export function insertCardContent(
  editor: Editor,
  content: Content,
  options: { contentType?: "markdown" } = {},
): void {
  let cardPos: number | null = null;
  let cardType = "";
  const chain = editor.chain().focus().insertContent(content, options);
  chain
    .command(({ tr, state }) => {
      const settled = settleAfterCard(tr, state);
      cardPos = settled.cardPos;
      cardType = settled.cardType;
      return true;
    })
    .run();
  editor.view.focus();
  if (cardPos !== null && TEXT_DIAGRAM_NODE_TYPES.has(cardType)) {
    emitExtensionEvent("diagram:edit-inline", { editor, pos: cardPos });
  }
}

export function insertFenceBlock(editor: Editor, fence: string): void {
  insertCardContent(editor, fence, { contentType: "markdown" });
}
