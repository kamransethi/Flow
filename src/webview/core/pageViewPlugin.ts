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
 * Reading-page budget in estimated line units, used only once a document
 * has an authored `\newpage` break (spec 261): further long runs paginate
 * automatically. A break-free document stays one unnumbered page card.
 */
export const PAGE_VIEW_PAGE_BUDGET = 52;

export interface PageViewLayoutItem {
  isPageBreak: boolean;
  isBlankLine?: boolean;
  /** Estimated height in line units; defaults to 1. */
  weight?: number;
  isHeading?: boolean;
}

/** Pure page plan: top-level `\newpage` divides pages; a leading break never makes page 0; with an authored break present, long runs auto-paginate by weight. */
export function computePageViewLayout(
  items: ReadonlyArray<PageViewLayoutItem>,
): PageViewLayout {
  const hasPageBreak = items.some((item) => item.isPageBreak);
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
      if (
        hasPageBreak &&
        pageHasContent &&
        !item.isBlankLine &&
        (overflows || headingOrphan)
      ) {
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

function createPageLabel(pageNumber: number): HTMLElement {
  const label = document.createElement("div");
  label.className = "page-view-page-label";
  label.textContent = `Page ${pageNumber}`;
  return label;
}

/** Bottom band of a page card; carries the centred page number when numbered. */
function createPageFooter(pageNumber: number | null): HTMLElement {
  const footer = document.createElement("div");
  footer.className = "page-view-page-footer";
  if (pageNumber !== null) footer.appendChild(createPageLabel(pageNumber));
  return footer;
}

/** Flat gap before an auto-paginated page (authored breaks are their own gap). */
function createPageGap(): HTMLElement {
  const gap = document.createElement("div");
  gap.className = "page-view-page-gap";
  return gap;
}

function createEmptyPage(pageNumber: number): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "page-view-page-marker";
  const emptyPage = document.createElement("div");
  emptyPage.className = "page-view-empty-page";
  emptyPage.appendChild(createPageLabel(pageNumber));
  wrap.appendChild(emptyPage);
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

/**
 * Structural break test, identical to export's shared `isPageBreakNode`:
 * a paragraph whose only content is unmarked token text. A marked token
 * (`**\\newpage**`, code, link) is ordinary text in both places.
 */
function isBreakNode(node: ProseMirrorNode): boolean {
  if (node.type.name !== "paragraph" || node.childCount === 0) return false;
  let text = "";
  let plain = true;
  node.forEach((child) => {
    if (!child.isText || child.marks.length > 0) plain = false;
    else text += child.text ?? "";
  });
  return plain && isPageBreakText(text);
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
      isPageBreak: isBreakNode(node),
      isBlankLine: node.type.name === "blankLinePlaceholder",
      weight: estimatePageViewWeight(node),
      isHeading: node.type.name === "heading",
    });
  });
  const hasPageBreak = children.some((child) => child.isPageBreak);
  const layout = computePageViewLayout(children);
  const pageStartPos = new Array<number>(layout.pageCount).fill(0);
  const autoPageStart = new Array<boolean>(layout.pageCount).fill(false);
  children.forEach((child, index) => {
    if (layout.nodeKind[index] === "break") {
      pageStartPos[layout.nodePage[index]] = child.pos + child.node.nodeSize;
    }
  });
  // Auto-paginated pages have no break node: their gap sits at the
  // position of the page's first block.
  for (let page = 1; page < layout.pageCount; page++) {
    const first = layout.pageFirstNode[page];
    if (first >= 0 && pageStartPos[page] === 0) {
      pageStartPos[page] = children[first].pos;
      autoPageStart[page] = true;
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
      if (page === 0 && layout.pageFirstNode[0] === index) {
        cls += " page-view-first-page";
      }
      attrs.class = cls;
    }
    decos.push(
      Decoration.node(child.pos, child.pos + child.node.nodeSize, attrs),
    );
  });

  for (let page = 0; page < layout.pageCount; page++) {
    const last = layout.pageLastNode[page];
    if (last === -1) {
      // A break-free empty document stays a plain empty editor.
      if (!hasPageBreak) continue;
      const startPos = page === 0 ? 0 : pageStartPos[page];
      decos.push(
        Decoration.widget(startPos, () => createEmptyPage(page + 1), {
          key: `page-view-empty-${page + 1}`,
          side: -1,
        }),
      );
      continue;
    }
    if (autoPageStart[page]) {
      decos.push(
        Decoration.widget(pageStartPos[page], createPageGap, {
          key: `page-view-gap-${page + 1}`,
          side: -1,
        }),
      );
    }
    const lastChild = children[last];
    const footerPos = lastChild.pos + lastChild.node.nodeSize;
    decos.push(
      Decoration.widget(
        footerPos,
        () => createPageFooter(hasPageBreak ? page + 1 : null),
        {
          key: `page-view-footer-${page + 1}-${hasPageBreak ? "numbered" : "plain"}`,
          side: -1,
        },
      ),
    );
  }

  return DecorationSet.create(doc, decos);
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
  const isBlank = (child: { node: ProseMirrorNode }) =>
    child.node.type.name === "blankLinePlaceholder";
  const hasContentBefore = (index: number) =>
    children
      .slice(0, index)
      .some((child) => !isBlank(child) && !isBreakNode(child.node));

  if (from !== to) {
    // Only an exact break selection is ours; a selection merely covering
    // a break (select-all, two pages) keeps default behaviour.
    const selected = children.find(
      (child, index) =>
        isBreakNode(child.node) &&
        hasContentBefore(index) &&
        ((from === child.pos + 1 &&
          to === child.pos + child.node.nodeSize - 1) ||
          (from === child.pos && to === child.pos + child.node.nodeSize)),
    );
    return selected
      ? { from: selected.pos, to: selected.pos + selected.node.nodeSize }
      : null;
  }

  const $pos = doc.resolve(from);
  if ($pos.depth < 1) return null;
  const blockStart = $pos.before(1);
  const index = children.findIndex((child) => child.pos === blockStart);
  if (index < 0 || isBreakNode(children[index].node)) return null;

  // Earliest/latest caret position inside a top-level block, descending
  // into nested first/last children (blockquote, list, table cell…).
  const edgePos = (node: ProseMirrorNode, pos: number, first: boolean) => {
    let current = node;
    let currentPos = pos;
    while (!current.isTextblock && !current.isAtom && current.childCount > 0) {
      const childIndex = first ? 0 : current.childCount - 1;
      let offset = currentPos + 1;
      for (let i = 0; i < childIndex; i++) offset += current.child(i).nodeSize;
      current = current.child(childIndex);
      currentPos = offset;
    }
    return first
      ? currentPos + (current.isAtom ? 0 : 1)
      : currentPos + current.nodeSize - (current.isAtom ? 0 : 1);
  };

  const neighbourBreak = (step: -1 | 1) => {
    let i = index + step;
    while (i >= 0 && i < children.length && isBlank(children[i])) i += step;
    return i >= 0 && i < children.length && isBreakNode(children[i].node)
      ? { child: children[i], index: i }
      : null;
  };

  if (
    key === "Backspace" &&
    from === edgePos(children[index].node, blockStart, true)
  ) {
    const prev = neighbourBreak(-1);
    // A leading break is invisible and creates no page; Backspace at the
    // document start must not silently delete it.
    if (prev && hasContentBefore(prev.index)) {
      return {
        from: prev.child.pos,
        to: prev.child.pos + prev.child.node.nodeSize,
      };
    }
  }
  if (
    key === "Delete" &&
    from === edgePos(children[index].node, blockStart, false)
  ) {
    const next = neighbourBreak(1);
    if (next && hasContentBefore(next.index)) {
      return {
        from: next.child.pos,
        to: next.child.pos + next.child.node.nodeSize,
      };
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
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing)
        return false;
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
