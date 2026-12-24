/** Heading hierarchy for the Outline tab. */

import type { TocPaneAnchor } from "./inspectorStore";

export type OutlineNode = {
  anchor: TocPaneAnchor;
  children: OutlineNode[];
};

export const UNTITLED_HEADING = "Untitled heading";

/**
 * Nest a flat, document-ordered heading list by level. A heading becomes a
 * child of the nearest earlier heading with a lower level, so a document that
 * jumps from h1 to h3 still produces a tree.
 */
export function buildOutlineTree(anchors: TocPaneAnchor[]): OutlineNode[] {
  const roots: OutlineNode[] = [];
  const stack: OutlineNode[] = [];

  for (const anchor of anchors) {
    const node: OutlineNode = { anchor, children: [] };
    while (
      stack.length > 0 &&
      stack[stack.length - 1]!.anchor.level >= anchor.level
    ) {
      stack.pop();
    }
    const parent = stack[stack.length - 1];
    (parent ? parent.children : roots).push(node);
    stack.push(node);
  }
  return roots;
}

/** Changes whenever the rendered tree would, but not when only the active heading moves. */
export function outlineSignature(anchors: TocPaneAnchor[]): string {
  return anchors
    .map((a) => `${a.id}\u0000${a.level}\u0000${a.pos}\u0000${a.textContent}`)
    .join("\u0001");
}
