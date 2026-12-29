import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { isPresentationSlideBoundary } from "../utils/presentationPanels";

export type PageViewNodeKind = "content" | "divider" | "leading-divider";

export interface PageViewLayout {
  pageCount: number;
  nodePage: number[];
  nodeKind: PageViewNodeKind[];
  pageFirstNode: number[];
  pageLastNode: number[];
}

/**
 * Reading-page budget in estimated line units. A long document with no
 * authored `---` dividers still paginates: a new page starts before the
 * block that would overflow the budget, and a heading near the bottom
 * of a page starts the next page instead of orphaning there.
 */
export const PAGE_VIEW_PAGE_BUDGET = 52;

export interface PageViewLayoutItem {
  isHr: boolean;
  isBlankLine?: boolean;
  /** Estimated height in line units; defaults to 1. */
  weight?: number;
  isHeading?: boolean;
}

/** Pure page plan: top-level hr divides pages; a leading hr never makes page 0; long runs auto-paginate by weight. */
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
    const isDivider = isPresentationSlideBoundary(
      "hr",
      item.isHr,
      false,
      false,
    );
    if (!isDivider) {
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
      nodeKind.push("leading-divider");
      return;
    }
    page++;
    contentIndices[page] = [];
    pageWeight = 0;
    pageHasContent = false;
    nodePage.push(page);
    nodeKind.push("divider");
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
    isHr: boolean;
    isBlankLine: boolean;
    weight: number;
    isHeading: boolean;
  }> = [];
  doc.forEach((node, pos) => {
    children.push({
      node,
      pos,
      isHr: node.type.name === "horizontalRule",
      isBlankLine: node.type.name === "blankLinePlaceholder",
      weight: estimatePageViewWeight(node),
      isHeading: node.type.name === "heading",
    });
  });
  const layout = computePageViewLayout(children);
  const pageStartPos = new Array<number>(layout.pageCount).fill(0);
  children.forEach((child, index) => {
    if (layout.nodeKind[index] === "divider") {
      pageStartPos[layout.nodePage[index]] = child.pos + child.node.nodeSize;
    }
  });
  // Auto-paginated pages have no divider node: their marker sits at the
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
    if (kind === "divider" || kind === "leading-divider") {
      attrs.class =
        kind === "leading-divider"
          ? "page-view-divider page-view-leading"
          : "page-view-divider";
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
  },
});

export const PageViewExtension = Extension.create({
  name: "pageView",
  addProseMirrorPlugins() {
    return [pageViewPlugin];
  },
});
