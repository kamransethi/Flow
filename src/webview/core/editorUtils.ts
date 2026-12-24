/**
 * Pure utility functions for the editor webview.
 * No module-level state — all inputs are explicit parameters.
 */

import { Editor } from "@tiptap/core";

export function scrollToBlock(editorInstance: Editor, pos: number) {
  editorInstance.commands.setTextSelection(pos);
  editorInstance.commands.focus();

  requestAnimationFrame(() => {
    try {
      const view = editorInstance.view;
      const domPos = view.domAtPos(pos);

      let element: Node = domPos.node;
      if (
        domPos.node.nodeType === Node.ELEMENT_NODE &&
        domPos.offset < domPos.node.childNodes.length
      ) {
        element = domPos.node.childNodes[domPos.offset];
      }

      if (element.nodeType === Node.TEXT_NODE) {
        element = element.parentElement as HTMLElement;
      }

      let target = element as HTMLElement;
      let depth = 0;
      while (
        target &&
        target.parentElement &&
        target.parentElement.id !== "editor" &&
        !target.parentElement.classList.contains("ProseMirror")
      ) {
        target = target.parentElement as HTMLElement;
        depth++;
        if (depth > 15) break;
      }

      if (target) {
        const toolbar = document.querySelector(".formatting-toolbar");
        const toolbarHeight = toolbar
          ? toolbar.getBoundingClientRect().height
          : 0;
        const offset = toolbarHeight + 16;

        const scrollContainer = document.documentElement;
        const targetRect = target.getBoundingClientRect();
        const scrollTop = scrollContainer.scrollTop + targetRect.top - offset;

        scrollContainer.scrollTop = scrollTop;
      }
    } catch (error) {
      console.warn("[Scroll] Could not scroll to block:", error);
    }
  });
}

export function formatLastUpdated(timestamp: number): string {
  if (timestamp === 0) return "";
  const date = new Date(timestamp);
  const formatter = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return formatter.format(date);
}

export function calculateReadingTime(words: number): string {
  const minutes = Math.max(1, Math.ceil(words / 200));
  return `${minutes} min read`;
}

/**
 * Simple hash function (djb2 algorithm) for content deduplication
 */
export function hashString(str: string): string {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) + hash + str.charCodeAt(i);
  }
  return hash.toString(36);
}

/**
 * Generate short request IDs used to correlate save logs between webview and extension host.
 */
export function createRequestId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
