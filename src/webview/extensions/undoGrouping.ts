/**
 * Undo grouping (review T-28 / §9.7): a transaction that changes block
 * structure (Enter splitting a block, inserting/removing/joining blocks,
 * changing a block's type or attributes) starts a new undo group, so Undo
 * after "line, Enter, more text" removes only the new line.
 *
 * Uses ProseMirror history's `closeHistory`, which the history plugin honours
 * on the same transaction before deciding whether to merge it into the
 * previous group. `newGroupDelay` keeps its default; plain typing still groups.
 */

import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { closeHistory } from "@tiptap/pm/history";
import type { Transaction } from "@tiptap/pm/state";
import {
  AttrStep,
  ReplaceAroundStep,
  ReplaceStep,
  type Step,
} from "@tiptap/pm/transform";
import type { TipTapPlugin } from "../core/tipTapPlugin";

function sliceHasBlock(step: ReplaceStep): boolean {
  const { slice } = step;
  if (slice.openStart > 0 || slice.openEnd > 0) return true;
  let block = false;
  slice.content.forEach((node) => {
    if (node.isBlock) block = true;
  });
  return block;
}

function stepChangesBlocks(step: Step, doc: PMNode): boolean {
  if (step instanceof ReplaceAroundStep) return true;
  if (step instanceof AttrStep) {
    const node = doc.nodeAt(step.pos);
    return node !== null && node.isBlock;
  }
  if (step instanceof ReplaceStep) {
    if (sliceHasBlock(step)) return true;
    const $from = doc.resolve(step.from);
    const $to = doc.resolve(step.to);
    return !$from.sameParent($to);
  }
  return false;
}

/** True when any step of `tr` alters block structure or block type. */
export function changesBlockStructure(tr: Transaction): boolean {
  return tr.steps.some((step, i) => stepChangesBlocks(step, tr.docs[i]));
}

export const UndoGrouping = Extension.create({
  name: "undoGrouping",

  dispatchTransaction({ transaction, next }) {
    if (
      transaction.docChanged &&
      transaction.getMeta("addToHistory") !== false &&
      changesBlockStructure(transaction)
    ) {
      closeHistory(transaction);
    }
    next(transaction);
  },
});

export const plugin: TipTapPlugin = {
  name: "undoGrouping",
  build(_ctx) {
    return UndoGrouping;
  },
};
