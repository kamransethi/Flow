/** Outline tab: the document's headings as a tree that follows the reading position. */

import type { InspectorTabInstance } from "../../core/inspectorTabs";
import { createEmptyState } from "../../core/uiDomFields";
import {
  buildOutlineTree,
  outlineSignature,
  UNTITLED_HEADING,
  type OutlineNode,
} from "./outlineTree";
import {
  currentInspectorStore,
  type InspectorStore,
  type TocPaneAnchor,
} from "./inspectorStore";

function renderNodes(
  nodes: OutlineNode[],
  parent: HTMLElement,
  onNavigate: (anchor: TocPaneAnchor) => void,
): void {
  for (const node of nodes) {
    const { anchor } = node;
    const label = anchor.textContent || UNTITLED_HEADING;
    const row = document.createElement("button");
    row.type = "button";
    row.className = "inspector-row inspector-outline-item";
    row.title = label;
    row.dataset.id = anchor.id;
    row.dataset.pos = String(anchor.pos);
    row.dataset.level = String(anchor.level);
    const text = document.createElement("span");
    text.className = "inspector-row-title";
    text.textContent = label;
    row.append(text);
    row.addEventListener("click", () => onNavigate(anchor));
    parent.append(row);

    if (node.children.length > 0) {
      const children = document.createElement("div");
      children.className = "inspector-outline-children";
      children.setAttribute("role", "group");
      renderNodes(node.children, children, onNavigate);
      parent.append(children);
    }
  }
}

function markActive(
  list: HTMLElement,
  anchors: TocPaneAnchor[],
  scroller: HTMLElement,
): void {
  const activeId = anchors.find((a) => a.isActive)?.id;
  let activeRow: HTMLElement | null = null;
  list
    .querySelectorAll<HTMLElement>(".inspector-outline-item")
    .forEach((row) => {
      const active = activeId !== undefined && row.dataset.id === activeId;
      row.classList.toggle("is-active", active);
      if (active) {
        row.setAttribute("aria-current", "location");
        activeRow = row;
      } else {
        row.removeAttribute("aria-current");
      }
    });
  if (!activeRow) return;

  const bounds = scroller.getBoundingClientRect();
  const rowBounds = (activeRow as HTMLElement).getBoundingClientRect();
  if (rowBounds.top < bounds.top) {
    scroller.scrollTop -= bounds.top - rowBounds.top;
  } else if (rowBounds.bottom > bounds.bottom) {
    scroller.scrollTop += rowBounds.bottom - bounds.bottom;
  }
}

export function mountOutlineTab(container: HTMLElement): InspectorTabInstance {
  const store: InspectorStore = currentInspectorStore();
  const list = document.createElement("div");
  list.className = "inspector-outline";
  list.setAttribute("aria-label", "Document outline");
  container.append(list);

  let renderedSignature: string | null = null;

  const render = (): void => {
    const { anchors } = store;
    const signature = outlineSignature(anchors);
    if (signature !== renderedSignature) {
      renderedSignature = signature;
      list.replaceChildren();
      if (anchors.length === 0) {
        list.append(
          createEmptyState({
            icon: "list-tree",
            title: "No headings yet",
            description: "Add a heading to build the outline.",
          }),
        );
      } else {
        renderNodes(
          buildOutlineTree(anchors),
          list,
          store.callbacks.onNavigate,
        );
      }
    }
    markActive(list, anchors, container);
  };

  render();
  const unsubscribe = store.subscribe("anchors", render);
  return {
    refresh: render,
    dispose: () => {
      unsubscribe();
      list.remove();
    },
  };
}
