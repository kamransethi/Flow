/**
 * Export captures a linked (external) diagram from its rendered card, but
 * linked files load lazily as they scroll into view, so a drawing the user
 * never scrolled to has no preview to capture. This loads such a file and
 * waits until its preview is in the DOM (or the file turns out missing or
 * unreadable, or the timeout passes) before the export captures it.
 */

import {
  loadExternalResource,
  subscribeExternalResource,
} from "../core/externalResourceBroker";

export const EXTERNAL_PREVIEW_TIMEOUT_MS = 10_000;

export function waitForExternalPreview(
  domNode: HTMLElement,
  filePath: string,
  previewSelector: string,
  timeoutMs = EXTERNAL_PREVIEW_TIMEOUT_MS,
): Promise<void> {
  if (domNode.querySelector(previewSelector)) return Promise.resolve();
  return new Promise<void>((resolve) => {
    let done = false;
    let unsubscribe: (() => void) | null = null;
    const finish = () => {
      if (done) return;
      done = true;
      observer.disconnect();
      clearTimeout(timer);
      unsubscribe?.();
      resolve();
    };
    const observer = new MutationObserver(() => {
      if (domNode.querySelector(previewSelector)) finish();
    });
    observer.observe(domNode, { childList: true, subtree: true });
    const timer = setTimeout(finish, timeoutMs);
    unsubscribe = subscribeExternalResource(filePath, (snapshot) => {
      if (snapshot.state === "missing" || snapshot.state === "error") finish();
    });
    if (done) unsubscribe();
    loadExternalResource(filePath);
  });
}
