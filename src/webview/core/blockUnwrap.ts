/**
 * Take a block's wrapper away without losing its content (spec 127 L3).
 * Shared by the `alert.remove` and `codeBlock.remove` editor commands and the
 * block properties card, so every surface unwraps the same way.
 *
 * - A callout is unwrapped: its child blocks (paragraphs, lists, code…)
 *   stay where they are, the `> [!TYPE]` wrapper goes.
 * - A code block becomes one paragraph per non-blank line, each line trimmed.
 *   Hard breaks would keep the line structure on screen, but they serialize
 *   as trailing double spaces, which do not parse back to the same document;
 *   separate paragraphs do. Leading spaces are dropped because four of them
 *   would turn the paragraph back into an indented code block on reload.
 *
 * Pure ProseMirror transforms on a transaction; no editor or DOM needed.
 */

import { Fragment, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import {
  NodeSelection,
  Selection,
  TextSelection,
  type Transaction,
} from "@tiptap/pm/state";
import { liftTarget } from "@tiptap/pm/transform";

export interface EnclosingBlock {
  /** Position before the block. */
  pos: number;
  node: ProseMirrorNode;
}

/**
 * The innermost node of `typeName` holding the selection: a node selection of
 * one, or the block around its start.
 */
export function findEnclosingBlock(
  selection: Selection,
  typeName: string,
): EnclosingBlock | null {
  if (
    selection instanceof NodeSelection &&
    selection.node.type.name === typeName
  ) {
    return { pos: selection.from, node: selection.node };
  }
  const { $from } = selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type.name === typeName) {
      return { pos: $from.before(depth), node };
    }
  }
  return null;
}

/** Replace the callout at `pos` with its own child blocks. */
export function unwrapCalloutAt(tr: Transaction, pos: number): boolean {
  const node = tr.doc.nodeAt(pos);
  if (!node || node.type.name !== "githubAlert" || node.childCount === 0) {
    return false;
  }
  const $start = tr.doc.resolve(pos + 1);
  const $end = tr.doc.resolve(pos + node.nodeSize - 1);
  const range = $start.blockRange($end, (parent) => parent === node);
  const target = range ? liftTarget(range) : null;
  if (range && target !== null && target !== undefined) {
    // Lifting keeps positions inside the content, so the cursor stays put.
    tr.lift(range, target);
    return true;
  }
  const $pos = tr.doc.resolve(pos);
  const index = $pos.index();
  if (!$pos.parent.canReplace(index, index + 1, node.content)) return false;
  tr.replaceWith(pos, pos + node.nodeSize, node.content);
  return true;
}

/** Turn the code block at `pos` into one paragraph per non-blank line. */
export function codeBlockToParagraphsAt(tr: Transaction, pos: number): boolean {
  const node = tr.doc.nodeAt(pos);
  if (!node || node.type.name !== "codeBlock") return false;
  const paragraph = tr.doc.type.schema.nodes.paragraph;
  if (!paragraph) return false;

  const lines = node.textContent.split("\n");
  const kept: Array<{ line: number; text: string; lead: number }> = [];
  lines.forEach((raw, line) => {
    const text = raw.trim();
    if (text) {
      kept.push({ line, text, lead: raw.length - raw.trimStart().length });
    }
  });
  const paragraphs = kept.length
    ? kept.map((k) => paragraph.create(null, tr.doc.type.schema.text(k.text)))
    : [paragraph.create()];
  const content = Fragment.from(paragraphs);

  const $pos = tr.doc.resolve(pos);
  const index = $pos.index();
  if (!$pos.parent.canReplace(index, index + 1, content)) return false;

  const caret = caretInCode(tr.selection, pos, node, lines);
  tr.replaceWith(pos, pos + node.nodeSize, content);

  // Put the cursor on the line it was on (or the next kept line).
  let paraIndex = 0;
  let column = 0;
  if (caret && kept.length) {
    const at = kept.findIndex((k) => k.line >= caret.line);
    if (at === -1) {
      paraIndex = kept.length - 1;
      column = kept[paraIndex].text.length;
    } else {
      paraIndex = at;
      const k = kept[at];
      column =
        k.line === caret.line
          ? Math.max(0, Math.min(k.text.length, caret.column - k.lead))
          : 0;
    }
  }
  let start = pos;
  for (let i = 0; i < paraIndex; i++) start += paragraphs[i].nodeSize;
  tr.setSelection(TextSelection.create(tr.doc, start + 1 + column));
  return true;
}

/** Line and column of the selection head inside the code block, if any. */
function caretInCode(
  selection: Selection,
  pos: number,
  node: ProseMirrorNode,
  lines: string[],
): { line: number; column: number } | null {
  const offset = selection.from - (pos + 1);
  if (offset < 0 || offset > node.content.size) return null;
  let rest = offset;
  for (let line = 0; line < lines.length; line++) {
    if (rest <= lines[line].length) return { line, column: rest };
    rest -= lines[line].length + 1;
  }
  return null;
}
