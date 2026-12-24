/**
 * Selection and insertion helpers behind the margin handle: put the cursor in
 * a top-level block so `block.*` commands (which act on the block holding the
 * selection) target it, and open an empty line after a block for the "+" menu.
 */

import type { Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { NodeSelection, Selection, TextSelection } from "@tiptap/pm/state";

const TEXT_WRAPPERS = new Set([
  "bulletList",
  "orderedList",
  "taskList",
  "blockquote",
  "githubAlert",
]);

/** True for blocks the "Turn into" commands can convert. */
export function isTextBlock(node: ProseMirrorNode): boolean {
  return node.isTextblock || TEXT_WRAPPERS.has(node.type.name);
}

/**
 * The top-level block at `pos`. The handle reports a position that can be
 * stale after an edit, so it falls back to finding the same node by identity.
 */
export function findTopLevelBlock(
  editor: Editor,
  node: ProseMirrorNode,
  pos: number,
): { node: ProseMirrorNode; pos: number } | null {
  const { doc } = editor.state;
  if (pos >= 0 && pos < doc.content.size && doc.nodeAt(pos) === node) {
    return { node, pos };
  }

  let found: { node: ProseMirrorNode; pos: number } | null = null;
  doc.forEach((child, offset) => {
    if (!found && child === node) {
      found = { node: child, pos: offset };
    }
  });
  return found;
}

/**
 * Puts the selection inside the block at `pos`, or selects it when it has no
 * text to hold a cursor (divider, diagram). Returns false when `pos` is not a
 * block. Does not focus the editor.
 */
export function selectBlockAt(editor: Editor, pos: number): boolean {
  const { doc } = editor.state;
  const node = pos >= 0 && pos < doc.content.size ? doc.nodeAt(pos) : null;
  if (!node) {
    return false;
  }

  let selection: Selection | null = null;
  if (!node.isLeaf) {
    const inner = Selection.findFrom(doc.resolve(pos + 1), 1, true);
    if (inner && inner.from > pos && inner.from < pos + node.nodeSize) {
      selection = inner;
    }
  }
  if (!selection && NodeSelection.isSelectable(node)) {
    selection = NodeSelection.create(doc, pos);
  }
  if (!selection) {
    return false;
  }

  editor.view.dispatch(editor.state.tr.setSelection(selection));
  return true;
}

/**
 * Moves the cursor to an empty paragraph after the block at `pos`, reusing the
 * block when it already is one. The "+" menu calls this just before running the
 * chosen command, so dismissing the menu leaves no stray line behind.
 */
export function prepareInsertionPoint(editor: Editor, pos: number): boolean {
  const { state } = editor;
  const block =
    pos >= 0 && pos < state.doc.content.size ? state.doc.nodeAt(pos) : null;
  if (!block) {
    return false;
  }

  if (block.type.name === "paragraph" && block.content.size === 0) {
    editor.view.dispatch(
      state.tr.setSelection(TextSelection.create(state.doc, pos + 1)),
    );
    return true;
  }

  const paragraph = state.schema.nodes.paragraph?.createAndFill();
  if (!paragraph) {
    return false;
  }

  const insertAt = pos + block.nodeSize;
  const tr = state.tr.insert(insertAt, paragraph);
  tr.setSelection(TextSelection.create(tr.doc, insertAt + 1));
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}
