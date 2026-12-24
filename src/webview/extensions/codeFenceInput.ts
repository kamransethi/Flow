/**
 * Typing a code fence in a paragraph, beyond TipTap's "``` then space":
 *
 * - `` ```text``` `` on one line becomes a code block holding `text`.
 * - A lone `` ``` `` (optionally with a lowercase language) and Enter becomes
 *   an empty code block.
 *
 * The one-line form never infers a language. TipTap's own rule fires on the
 * space after "```word", so "```js code```" is already a `js` block holding
 * "code```" by the time the closing fence is typed.
 *
 * Only a paragraph converts, so a heading is left alone. The rules reuse
 * TipTap's own guard (`canReplaceWith`), so a block that cannot hold a code
 * block (some table cells) stays a paragraph.
 */

import { InputRule, type Editor } from "@tiptap/core";
import type { NodeType } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";

/** `` ```body``` `` with the closing fence just typed. */
const ONE_LINE_FENCE = /^```([^`]+)```$/;

/** A fence with an optional lowercase info string, as typed before Enter. */
const LONE_FENCE = /^```([a-z][a-z0-9+#_-]*)?$/;

export function oneLineFenceInputRule(type: NodeType): InputRule {
  return new InputRule({
    find: ONE_LINE_FENCE,
    handler: ({ state, range, match }) => {
      const text = match[1].trim();
      if (!text) return null;
      const $start = state.doc.resolve(range.from);
      const $end = state.doc.resolve(range.to);
      if (
        $start.parent.type.name !== "paragraph" ||
        $start.parentOffset !== 0 ||
        $end.parentOffset !== $end.parent.content.size
      ) {
        return null;
      }
      if (
        !$start
          .node(-1)
          .canReplaceWith($start.index(-1), $start.indexAfter(-1), type)
      ) {
        return null;
      }
      const { tr } = state;
      tr.delete(range.from, range.to).setBlockType(
        range.from,
        range.from,
        type,
        { language: null },
      );
      tr.insertText(text, range.from);
      tr.setSelection(TextSelection.create(tr.doc, range.from + text.length));
      return undefined;
    },
  });
}

/**
 * Enter at the end of a paragraph that holds only a fence. False when the
 * paragraph is anything else, so Enter keeps its usual job.
 */
export function convertLoneFenceOnEnter(
  editor: Editor,
  type: NodeType,
): boolean {
  const { selection } = editor.state;
  const { $from } = selection;
  if (!selection.empty || $from.parent.type.name !== "paragraph") return false;
  if ($from.parentOffset !== $from.parent.content.size) return false;
  const match = LONE_FENCE.exec($from.parent.textContent);
  // Mermaid and OpenFlowKit diagrams are not code blocks; leave those fences
  // to their own rules.
  if (!match || match[1] === "mermaid" || match[1] === "ofk") return false;
  if (
    !$from.node(-1).canReplaceWith($from.index(-1), $from.indexAfter(-1), type)
  ) {
    return false;
  }
  return editor.commands.command(({ tr }) => {
    const start = $from.start();
    tr.delete(start, $from.pos).setBlockType(start, start, type, {
      language: match[1] ?? null,
    });
    tr.setSelection(TextSelection.create(tr.doc, start));
    return true;
  });
}
