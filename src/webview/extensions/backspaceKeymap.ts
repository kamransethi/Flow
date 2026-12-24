/**
 * Backspace while writing (review T-20):
 *
 * - Right after an autoformat (`# ` → heading, `- ` → list, …) Backspace
 *   gives back the typed characters. TipTap's `undoInputRule` already does
 *   this, but its record is wiped by any transaction a plugin appends — the
 *   trailing-paragraph plugin appends one whenever the formatted block is the
 *   last in the document — so Backspace left an empty paragraph instead. This
 *   keeps its own copy of the record across appended transactions.
 * - At the start of a heading, Backspace first turns it into a paragraph
 *   rather than merging it into the block above.
 */

import { Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import type { Step } from "@tiptap/pm/transform";
import type { TipTapPlugin } from "../core/tipTapPlugin";

/** What TipTap's input-rules plugin stores for the rule just applied. */
interface InputRuleRecord {
  transform: { steps: readonly Step[]; docs: readonly ProseMirrorNode[] };
  from: number;
  to: number;
  text?: string;
}

interface UndoableAutoformat {
  rule: InputRuleRecord;
  /** Steps plugins appended after the rule, each with the doc it applied to. */
  appended: Array<{ step: Step; doc: ProseMirrorNode }>;
}

export const autoformatUndoKey = new PluginKey<UndoableAutoformat | null>(
  "autoformatUndo",
);

function isInputRuleRecord(value: unknown): value is InputRuleRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<InputRuleRecord>;
  return (
    typeof record.from === "number" &&
    typeof record.to === "number" &&
    Array.isArray(record.transform?.steps)
  );
}

/** The input-rule record a transaction carries, if an input rule made it. */
function inputRuleRecordOf(
  tr: Transaction,
  state: EditorState,
): InputRuleRecord | null {
  for (const plugin of state.plugins) {
    if (!(plugin.spec as { isInputRules?: boolean }).isInputRules) continue;
    const meta: unknown = tr.getMeta(plugin);
    if (isInputRuleRecord(meta)) return meta;
  }
  return null;
}

export function autoformatUndoPlugin(): Plugin<UndoableAutoformat | null> {
  return new Plugin<UndoableAutoformat | null>({
    key: autoformatUndoKey,
    state: {
      init: () => null,
      apply(tr, prev, _oldState, newState) {
        const rule = inputRuleRecordOf(tr, newState);
        if (rule) return { rule, appended: [] };
        if (!prev) return null;
        if (tr.getMeta("appendedTransaction")) {
          if (!tr.docChanged) return prev;
          return {
            rule: prev.rule,
            appended: [
              ...prev.appended,
              ...tr.steps.map((step, i) => ({ step, doc: tr.docs[i] })),
            ],
          };
        }
        return tr.selectionSet || tr.docChanged ? null : prev;
      },
    },
  });
}

/**
 * Undo the autoformat just applied, as `undoInputRule` does, also reverting
 * the steps plugins appended after it. Null when there is nothing to undo.
 */
export function undoAutoformat(state: EditorState): Transaction | null {
  const record = autoformatUndoKey.getState(state);
  if (!record) return null;
  const tr = state.tr;
  for (let i = record.appended.length - 1; i >= 0; i--) {
    const { step, doc } = record.appended[i];
    tr.step(step.invert(doc));
  }
  const { steps, docs } = record.rule.transform;
  for (let i = steps.length - 1; i >= 0; i--) {
    tr.step(steps[i].invert(docs[i]));
  }
  const { from, to, text } = record.rule;
  if (text) {
    const marks = tr.doc.resolve(from).marks();
    tr.replaceWith(from, to, state.schema.text(text, marks));
  } else {
    tr.delete(from, to);
  }
  return tr;
}

/** Backspace at the very start of a heading: make it a paragraph. */
export function headingToParagraph(state: EditorState): Transaction | null {
  const { selection, schema } = state;
  const paragraph = schema.nodes.paragraph;
  if (!selection.empty || !paragraph) return null;
  const { $from } = selection;
  if ($from.parent.type.name !== "heading" || $from.parentOffset !== 0) {
    return null;
  }
  return state.tr.setBlockType($from.pos, $from.pos, paragraph);
}

export const BackspaceKeymap = Extension.create({
  name: "backspaceKeymap",

  // Ahead of the core keymap's Backspace (joinBackward).
  priority: 101,

  addProseMirrorPlugins() {
    return [autoformatUndoPlugin()];
  },

  addKeyboardShortcuts() {
    return {
      Backspace: () => {
        const { state, view } = this.editor;
        const tr = undoAutoformat(state) ?? headingToParagraph(state);
        if (!tr) return false;
        view.dispatch(tr);
        return true;
      },
    };
  },
});

export const plugin: TipTapPlugin = {
  name: "backspaceKeymap",
  build(_ctx) {
    return BackspaceKeymap;
  },
};
