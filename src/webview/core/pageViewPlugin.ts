import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { isPageBreakText } from "../../shared/pageView";

export type PageViewNodeKind = "content" | "break" | "leading-break";

export interface PageViewLayout {
  pageCount: number;
  nodePage: number[];
  nodeKind: PageViewNodeKind[];
  pageFirstNode: number[];
  pageLastNode: number[];
}

/**
 * Reading-page budget in estimated line units. A long document with no
 * authored `\newpage` breaks still paginates: a new page starts before the
 * block that would overflow the budget, and a heading near the bottom
 * of a page starts the next page instead of orphaning there.
 */
export const PAGE_VIEW_PAGE_BUDGET = 52;

export interface PageViewLayoutItem {
  isPageBreak: boolean;
  isBlankLine?: boolean;
  /** Estimated height in line units; defaults to 1. */
  weight?: number;
  isHeading?: boolean;
}

/** Pure page plan: top-level `\newpage` divides pages; a leading break never makes page 0; long runs auto-paginate by weight. */
export function computePageViewLayout(
  items: ReadonlyArray<PageViewLayoutItem>,
): PageViewLayout {
  let page = 0;
  let seenContent = false;
  let pageWeight = 0;
  let pageHasContent = false;
  const nodePage: number[] = [];
  const nodeKind: PageViewNodeKind[] = [];
  const contentIndices: number[][] = [[]];

  items.forEach((item, index) => {
    if (!item.isPageBreak) {
      const weight = Math.max(1, item.weight ?? 1);
      const overflows = pageWeight + weight > PAGE_VIEW_PAGE_BUDGET;
      const headingOrphan =
        item.isHeading === true && pageWeight > PAGE_VIEW_PAGE_BUDGET * 0.72;
      if (pageHasContent && !item.isBlankLine && (overflows || headingOrphan)) {
        page++;
        contentIndices[page] = [];
        pageWeight = 0;
        pageHasContent = false;
      }
      if (!item.isBlankLine) {
        seenContent = true;
        pageHasContent = true;
      }
      pageWeight += weight;
      contentIndices[page].push(index);
      nodePage.push(page);
      nodeKind.push("content");
      return;
    }
    if (!seenContent) {
      nodePage.push(0);
      nodeKind.push("leading-break");
      return;
    }
    page++;
    contentIndices[page] = [];
    pageWeight = 0;
    pageHasContent = false;
    nodePage.push(page);
    nodeKind.push("break");
  });

  return {
    pageCount: page + 1,
    nodePage,
    nodeKind,
    pageFirstNode: contentIndices.map((indices) => indices[0] ?? -1),
    pageLastNode: contentIndices.map(
      (indices) => indices[indices.length - 1] ?? -1,
    ),
  };
}

function createPageMarker(pageNumber: number, empty: boolean): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "page-view-page-marker";
  const label = document.createElement("div");
  label.className = "page-view-page-label";
  label.textContent = `Page ${pageNumber}`;
  wrap.appendChild(label);
  if (empty) {
    const emptyPage = document.createElement("div");
    emptyPage.className = "page-view-empty-page";
    wrap.appendChild(emptyPage);
  }
  return wrap;
}

/** Estimated rendered height of a top-level block, in line units. */
export function estimatePageViewWeight(node: ProseMirrorNode): number {
  const name = node.type.name;
  if (name === "blankLinePlaceholder") return 1;
  // Media/diagram embeds render tall regardless of their tiny node size.
  if (
    name === "image" ||
    name.includes("diagram") ||
    name.includes("embed") ||
    name === "htmlBlock"
  )
    return 18;
  const lines = Math.ceil(node.nodeSize / 80);
  if (name === "heading") return lines + 3;
  if (name === "table") return Math.max(4, Math.ceil(node.nodeSize / 55));
  if (name === "codeBlock") return Math.max(3, lines + 2);
  return Math.max(2, lines + 1);
}

export function buildPageViewDecorations(doc: ProseMirrorNode): DecorationSet {
  const children: Array<{
    node: ProseMirrorNode;
    pos: number;
    isPageBreak: boolean;
    isBlankLine: boolean;
    weight: number;
    isHeading: boolean;
  }> = [];
  doc.forEach((node, pos) => {
    children.push({
      node,
      pos,
      isPageBreak:
        node.type.name === "paragraph" && isPageBreakText(node.textContent),
      isBlankLine: node.type.name === "blankLinePlaceholder",
      weight: estimatePageViewWeight(node),
      isHeading: node.type.name === "heading",
    });
  });
  const layout = computePageViewLayout(children);
  const pageStartPos = new Array<number>(layout.pageCount).fill(0);
  children.forEach((child, index) => {
    if (layout.nodeKind[index] === "break") {
      pageStartPos[layout.nodePage[index]] = child.pos + child.node.nodeSize;
    }
  });
  // Auto-paginated pages have no break node: their marker sits at the
  // position of the page's first block.
  for (let page = 1; page < layout.pageCount; page++) {
    const first = layout.pageFirstNode[page];
    if (first >= 0 && pageStartPos[page] === 0) {
      pageStartPos[page] = children[first].pos;
    }
  }
  const decos: Decoration[] = [];

  children.forEach((child, index) => {
    const kind = layout.nodeKind[index];
    const attrs: Record<string, string> = {};
    if (kind === "break" || kind === "leading-break") {
      attrs.class =
        kind === "leading-break"
          ? "page-view-break page-view-leading"
          : "page-view-break";
    } else {
      const page = layout.nodePage[index];
      let cls = "page-view-node";
      if (layout.pageFirstNode[page] === index) cls += " page-view-page-start";
      if (layout.pageLastNode[page] === index) cls += " page-view-page-end";
      attrs.class = cls;
    }
    decos.push(
      Decoration.node(child.pos, child.pos + child.node.nodeSize, attrs),
    );
  });

  for (let page = 0; page < layout.pageCount; page++) {
    const pageEnd = layout.pageFirstNode[page] === -1;
    const startPos = page === 0 ? 0 : pageStartPos[page];
    decos.push(
      Decoration.widget(startPos, () => createPageMarker(page + 1, pageEnd), {
        key: `page-view-marker-${page + 1}-${pageEnd ? "empty" : "full"}`,
        side: -1,
      }),
    );
  }

  return DecorationSet.create(doc, decos);
}

function isBreakNode(node: ProseMirrorNode): boolean {
  return node.type.name === "paragraph" && isPageBreakText(node.textContent);
}

/**
 * Simple break removal (Kamran 2026-12-29): Backspace at the start of a
 * page (or with the break selected) deletes the `\newpage` paragraph and
 * merges pages; Delete at the end of the previous page does the same.
 * Without this, Backspace would join the page text into the token
 * paragraph and corrupt it. One transaction, so Undo restores the break.
 */
export function pageBreakDeleteRange(
  doc: ProseMirrorNode,
  from: number,
  to: number,
  key: "Backspace" | "Delete",
): { from: number; to: number } | null {
  const children: Array<{ node: ProseMirrorNode; pos: number }> = [];
  doc.forEach((node, pos) => children.push({ node, pos }));
  const breaks = children.filter((child) => isBreakNode(child.node));

  if (from !== to) {
    const selected = breaks.find(
      (child) =>
        from <= child.pos + 1 && to >= child.pos + child.node.nodeSize - 1,
    );
    return selected
      ? { from: selected.pos, to: selected.pos + selected.node.nodeSize }
      : null;
  }

  const $pos = doc.resolve(from);
  if ($pos.depth < 1) return null;
  const blockStart = $pos.before(1);
  const blockEnd = $pos.after(1);
  const index = children.findIndex((child) => child.pos === blockStart);
  if (index < 0) return null;

  if (key === "Backspace" && from === blockStart + 1) {
    const prev = children[index - 1];
    if (prev && isBreakNode(prev.node)) {
      return { from: prev.pos, to: prev.pos + prev.node.nodeSize };
    }
    if (isBreakNode(children[index].node)) {
      return { from: blockStart, to: blockEnd };
    }
  }
  if (key === "Delete" && from === blockEnd - 1) {
    const next = children[index + 1];
    if (next && isBreakNode(next.node)) {
      return { from: next.pos, to: next.pos + next.node.nodeSize };
    }
  }
  return null;
}

export const pageViewPluginKey = new PluginKey("pageView");

export const pageViewPlugin = new Plugin({
  key: pageViewPluginKey,
  state: {
    init: () => ({ active: false }),
    apply(tr, value) {
      const action = tr.getMeta(pageViewPluginKey);
      return action ? { ...value, ...action } : value;
    },
  },
  props: {
    decorations(state) {
      const pluginState = pageViewPluginKey.getState(state) as
        { active?: boolean } | undefined;
      if (!pluginState?.active) return null;
      return buildPageViewDecorations(state.doc);
    },
    handleKeyDown(view, event) {
      if (event.key !== "Backspace" && event.key !== "Delete") return false;
      const pluginState = pageViewPluginKey.getState(view.state) as
        { active?: boolean } | undefined;
      if (!pluginState?.active) return false;
      const { from, to } = view.state.selection;
      const range = pageBreakDeleteRange(view.state.doc, from, to, event.key);
      if (!range) return false;
      view.dispatch(view.state.tr.delete(range.from, range.to));
      return true;
    },
  },
});

export const PageViewExtension = Extension.create({
  name: "pageView",
  addProseMirrorPlugins() {
    return [pageViewPlugin];
  },
});
