/**
 * Commands on the block under the cursor, opened from the block handle
 * (ADR 0013). The handle selects the block (or puts the cursor in it) first.
 */

import type { Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { NodeSelection, Selection, TextSelection } from "@tiptap/pm/state";
import { generateGfmSlug } from "../../shared/headingUtils";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import { copyToClipboard } from "../utils/clipboardUtils";
import { registerEditorCommand } from "./editorCommands";

export interface CurrentBlock {
  node: ProseMirrorNode;
  /** Position before the block. */
  from: number;
  /** Position after the block. */
  to: number;
}

/**
 * The top-level block holding the selection. Nested content (a list item, a
 * table cell) resolves to the list or table, which is what the handle shows.
 */
export function resolveCurrentBlock(editor: Editor): CurrentBlock | null {
  const { selection } = editor.state;

  if (selection instanceof NodeSelection && selection.$from.depth === 0) {
    return { node: selection.node, from: selection.from, to: selection.to };
  }

  const { $from } = selection;
  if ($from.depth === 0) {
    return null;
  }

  const from = $from.before(1);
  const node = $from.node(1);
  return { node, from, to: from + node.nodeSize };
}

/** Text fragments reserve "-", "&" and "," as syntax. */
function encodeFragmentPart(text: string): string {
  return encodeURIComponent(text).replace(/-/g, "%2D");
}

const FRAGMENT_FULL_TEXT_LIMIT = 80;
const FRAGMENT_EDGE_WORDS = 6;

function textFragmentLink(blockText: string): string | null {
  const text = blockText.replace(/\s+/g, " ").trim();
  if (!text) {
    return null;
  }

  if (text.length <= FRAGMENT_FULL_TEXT_LIMIT) {
    return `#:~:text=${encodeFragmentPart(text)}`;
  }

  const words = text.split(" ");
  if (words.length <= FRAGMENT_EDGE_WORDS * 2) {
    return `#:~:text=${encodeFragmentPart(text)}`;
  }

  const start = words.slice(0, FRAGMENT_EDGE_WORDS).join(" ");
  const end = words.slice(-FRAGMENT_EDGE_WORDS).join(" ");
  return `#:~:text=${encodeFragmentPart(start)},${encodeFragmentPart(end)}`;
}

/**
 * Headings link by GFM slug, numbered in document order exactly like
 * `scrollEditorToSlug` so duplicate titles resolve to the same heading.
 */
function headingAnchor(editor: Editor, block: CurrentBlock): string | null {
  const slugs = new Set<string>();
  let anchor: string | null = null;

  editor.state.doc.descendants((node, pos) => {
    if (anchor !== null) {
      return false;
    }
    if (node.type.name !== "heading") {
      return true;
    }
    const slug = generateGfmSlug(node.textContent, slugs);
    if (pos === block.from) {
      anchor = slug ? `#${slug}` : null;
    }
    return false;
  });

  return anchor;
}

function blockLink(editor: Editor, block: CurrentBlock): string | null {
  if (block.node.type.name === "heading") {
    return headingAnchor(editor, block);
  }

  return textFragmentLink(
    block.node.textBetween(0, block.node.content.size, " "),
  );
}

function notify(message: string): void {
  postTypedMessage(MessageType.SHOW_STATUS, { message, durationMs: 2500 });
}

const hasBlock = (editor: Editor): boolean =>
  resolveCurrentBlock(editor) !== null;

registerEditorCommand({
  id: "block.duplicate",
  isEnabled: hasBlock,
  run: (editor) => {
    const block = resolveCurrentBlock(editor);
    if (!block) {
      return;
    }

    editor
      .chain()
      .focus()
      .command(({ tr }) => {
        tr.insert(block.to, block.node.copy(block.node.content));
        // Land inside the copy so the next action targets it.
        tr.setSelection(Selection.near(tr.doc.resolve(block.to), 1));
        return true;
      })
      .run();
  },
});

/**
 * Swaps the current top-level block with its sibling in `direction`, keeping
 * the selection on the same content. No-op (but handled) at either edge.
 */
function moveCurrentBlock(editor: Editor, direction: -1 | 1): boolean {
  const block = resolveCurrentBlock(editor);
  if (!block) {
    return false;
  }

  const { doc, selection } = editor.state;
  const $edge = doc.resolve(direction < 0 ? block.from : block.to);
  const sibling = direction < 0 ? $edge.nodeBefore : $edge.nodeAfter;
  if (!sibling) {
    return true;
  }

  const rangeFrom = direction < 0 ? block.from - sibling.nodeSize : block.from;
  const rangeTo = direction < 0 ? block.to : block.to + sibling.nodeSize;
  const ordered = direction < 0 ? [block.node, sibling] : [sibling, block.node];
  // The block's content shifts by the sibling's size; the selection moves with it.
  const shift = direction * sibling.nodeSize;
  const insideBlock = selection.from >= block.from && selection.to <= block.to;

  return editor
    .chain()
    .focus()
    .command(({ tr }) => {
      tr.replaceWith(rangeFrom, rangeTo, ordered);
      tr.setSelection(
        !insideBlock
          ? Selection.near(tr.doc.resolve(block.from + shift + 1))
          : selection instanceof NodeSelection
            ? NodeSelection.create(tr.doc, selection.from + shift)
            : selection instanceof TextSelection
              ? TextSelection.create(
                  tr.doc,
                  selection.anchor + shift,
                  selection.head + shift,
                )
              : Selection.near(tr.doc.resolve(block.from + shift + 1)),
      );
      tr.scrollIntoView();
      return true;
    })
    .run();
}

registerEditorCommand({
  id: "block.moveUp",
  isEnabled: hasBlock,
  run: (editor) => {
    moveCurrentBlock(editor, -1);
  },
});

registerEditorCommand({
  id: "block.moveDown",
  isEnabled: hasBlock,
  run: (editor) => {
    moveCurrentBlock(editor, 1);
  },
});

registerEditorCommand({
  id: "block.delete",
  isEnabled: hasBlock,
  run: (editor) => {
    const block = resolveCurrentBlock(editor);
    if (!block) {
      return;
    }

    editor
      .chain()
      .focus()
      .command(({ tr }) => {
        tr.delete(block.from, block.to);
        return true;
      })
      .run();
  },
});

registerEditorCommand({
  id: "block.copyLink",
  isEnabled: hasBlock,
  run: (editor) => {
    const block = resolveCurrentBlock(editor);
    const link = block ? blockLink(editor, block) : null;
    if (!link) {
      notify("This block has no text to link to");
      return;
    }

    void copyToClipboard(link).then((copied) =>
      notify(copied ? "Copied link to block" : "Couldn't copy the link"),
    );
  },
});
