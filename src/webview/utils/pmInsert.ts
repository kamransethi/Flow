/**
 * pmInsert.ts — Safe ProseMirror insertion utilities.
 *
 * TipTap's `insertContent` / `insertContentAt` commands route JSON fragments
 * through the schema content-parser, which re-checks mark allowances at each
 * node boundary.  Inside table cells, blockquotes, list items, and task-list
 * items this silently strips marks (link, bold, etc.) before dispatching the
 * transaction — the text is inserted but the mark is lost.
 *
 * These helpers bypass TipTap's resolver entirely by constructing ProseMirror
 * nodes directly from the schema and dispatching a raw `tr.replaceWith`.
 * This is the only reliable way to insert marked text at an arbitrary position
 * regardless of which container node surrounds the cursor.
 */

import type { Editor } from "@tiptap/core";

export interface LinkAttrs {
  href: string;
  target?: string;
  rel?: string;
}

/**
 * Replace the range [from, to) with a text node carrying a link mark.
 * Works correctly inside table cells, blockquotes, list items, task items,
 * and GitHub alert blocks — everywhere TipTap's insertContentAt loses marks.
 */
export function replaceRangeWithLinkedText(
  editor: Editor,
  from: number,
  to: number,
  text: string,
  linkAttrs: LinkAttrs,
): void {
  const { state, view } = editor;
  const { schema } = state;

  const linkMarkType = schema.marks["link"];
  const mark = linkMarkType?.create(linkAttrs);
  const textNode = mark ? schema.text(text, [mark]) : schema.text(text);

  view.dispatch(state.tr.replaceWith(from, to, textNode));
}

/**
 * Insert a linked text node at `pos` (no deletion).
 * Appends an optional trailing space as a separate unlinked text node so the
 * cursor leaves the link after insertion — identical to how TipTap's link
 * commands behave in normal paragraphs.
 */
export function insertLinkedText(
  editor: Editor,
  pos: number,
  text: string,
  linkAttrs: LinkAttrs,
  { trailingSpace = true }: { trailingSpace?: boolean } = {},
): void {
  const { state, view } = editor;
  const { schema } = state;

  const linkMarkType = schema.marks["link"];
  const mark = linkMarkType?.create(linkAttrs);
  const textNode = mark ? schema.text(text, [mark]) : schema.text(text);

  let tr = state.tr.insert(pos, textNode);

  if (trailingSpace) {
    const spaceNode = schema.text(" ");
    tr = tr.insert(pos + textNode.nodeSize, spaceNode);
  }

  view.dispatch(tr);
}
