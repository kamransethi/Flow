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

/** Pure page plan: top-level hr divides pages; a leading hr never makes page 0. */
export function computePageViewLayout(
  items: ReadonlyArray<{ isHr: boolean; isBlankLine?: boolean }>,
): PageViewLayout {
  let page = 0;
  let seenContent = false;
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
      if (!item.isBlankLine) seenContent = true;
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

export function buildPageViewDecorations(doc: ProseMirrorNode): DecorationSet {
  const children: Array<{
    node: ProseMirrorNode;
    pos: number;
    isHr: boolean;
    isBlankLine: boolean;
  }> = [];
  doc.forEach((node, pos) => {
    children.push({
      node,
      pos,
      isHr: node.type.name === "horizontalRule",
      isBlankLine: node.type.name === "blankLinePlaceholder",
    });
  });
  const layout = computePageViewLayout(children);
  const pageStartPos = new Array<number>(layout.pageCount).fill(0);
  children.forEach((child, index) => {
    if (layout.nodeKind[index] === "divider") {
      pageStartPos[layout.nodePage[index]] = child.pos + child.node.nodeSize;
    }
  });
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
