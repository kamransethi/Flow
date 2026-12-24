/**
 * selectLinkLabel — from a row of the Links tab, select the visible text of
 * the link in the editor so the writer sees which link to fix.
 *
 * A note can link to one target several times (the row shows `x3`): the first
 * click selects the first link, each further click the next one, wrapping.
 */

import type { Editor } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { linkOccurrences, linkRunEnd, linkMark } from "./findReportedLink";

export interface LinkRowTarget {
  rawHref: string;
  linkType: "wikilink" | "markdown";
}

export interface LinkRange {
  from: number;
  to: number;
}

function labelRange(doc: PmNode, pos: number): LinkRange | null {
  const node = doc.resolve(pos).nodeAfter;
  if (!node) return null;
  if (!node.isText) return { from: pos, to: pos + node.nodeSize };
  const mark = linkMark(node);
  if (!mark) return null;
  return { from: pos, to: linkRunEnd(doc, pos, mark.attrs.href) };
}

/** The visible text of every link a row stands for, in document order. */
export function findLinkLabelRanges(
  doc: PmNode,
  target: LinkRowTarget,
): LinkRange[] {
  const positions = linkOccurrences(
    doc,
    {
      rawTarget: target.rawHref,
      lineNumber: 0,
      wikilink: target.linkType === "wikilink",
    },
    true,
  );
  const ranges: LinkRange[] = [];
  for (const pos of positions) {
    const range = labelRange(doc, pos);
    if (range) ranges.push(range);
  }
  return ranges;
}

/** The range after the one already selected, wrapping; the first otherwise. */
export function nextLinkRange(
  ranges: LinkRange[],
  selection: LinkRange,
): LinkRange | null {
  if (ranges.length === 0) return null;
  const current = ranges.findIndex(
    (r) => r.from === selection.from && r.to === selection.to,
  );
  return ranges[(current + 1) % ranges.length];
}

/** Select the next link for `target`; returns false when none is in the note. */
export function selectLinkLabel(
  editor: Editor,
  target: LinkRowTarget,
): boolean {
  const { from, to } = editor.state.selection;
  const range = nextLinkRange(findLinkLabelRanges(editor.state.doc, target), {
    from,
    to,
  });
  if (!range) return false;
  editor.chain().focus().setTextSelection(range).scrollIntoView().run();
  return true;
}
