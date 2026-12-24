/**
 * Floating horizontal scrollbar for wide tables and no-wrap code blocks.
 *
 * Both `.tableWrapper` and `.code-block-ui-pre` scroll horizontally on their
 * own, but their native scrollbar sits at the element's own bottom edge —
 * once the user scrolls down so that edge is off-screen, there is no visible
 * way to know the content still scrolls horizontally. This mirrors that
 * native scrollbar in a bar fixed to the bottom of the viewport whenever the
 * widest in-view overflowing element's own scrollbar isn't visible.
 */

import { rafThrottle } from "../utils/debounce";

const TRACKED_SELECTOR = ".tableWrapper, .code-block-ui-pre";

export interface FloatingScrollbarController {
  destroy(): void;
}

export function initFloatingScrollbars(): FloatingScrollbarController {
  const bar = document.createElement("div");
  bar.className = "floating-hscrollbar";
  const spacer = document.createElement("div");
  spacer.className = "floating-hscrollbar-spacer";
  bar.appendChild(spacer);
  document.body.appendChild(bar);

  let activeTarget: HTMLElement | null = null;
  let syncing = false;

  const findCandidate = (): HTMLElement | null => {
    const nodes = document.querySelectorAll<HTMLElement>(TRACKED_SELECTOR);
    let best: HTMLElement | null = null;
    let bestTop = Infinity;
    nodes.forEach((el) => {
      if (el.scrollWidth <= el.clientWidth + 1) return;
      const rect = el.getBoundingClientRect();
      const scrollbarHidden = rect.bottom > window.innerHeight;
      const partlyVisible = rect.top < window.innerHeight && rect.bottom > 0;
      if (scrollbarHidden && partlyVisible && rect.top < bestTop) {
        best = el;
        bestTop = rect.top;
      }
    });
    return best;
  };

  const onBarScroll = () => {
    if (syncing || !activeTarget) return;
    syncing = true;
    activeTarget.scrollLeft = bar.scrollLeft;
    syncing = false;
  };
  bar.addEventListener("scroll", onBarScroll, { passive: true });

  const onDocumentScroll = (event: Event) => {
    if (syncing || !activeTarget) return;
    if (event.target !== activeTarget) return;
    syncing = true;
    bar.scrollLeft = activeTarget.scrollLeft;
    syncing = false;
  };
  document.addEventListener("scroll", onDocumentScroll, {
    capture: true,
    passive: true,
  });

  const update = () => {
    const target = findCandidate();
    activeTarget = target;

    if (!target) {
      bar.classList.remove("is-visible");
      return;
    }

    const rect = target.getBoundingClientRect();
    const left = Math.max(rect.left, 0);
    const right = Math.min(rect.right, window.innerWidth);
    const width = right - left;

    if (width <= 0) {
      bar.classList.remove("is-visible");
      return;
    }

    bar.classList.add("is-visible");
    bar.style.left = `${left}px`;
    bar.style.width = `${width}px`;
    spacer.style.width = `${target.scrollWidth}px`;

    syncing = true;
    bar.scrollLeft = target.scrollLeft;
    syncing = false;
  };

  const scheduleUpdate = rafThrottle(update);

  window.addEventListener("scroll", scheduleUpdate, { passive: true });
  window.addEventListener("resize", scheduleUpdate);

  const resizeObserver = new ResizeObserver(scheduleUpdate);
  const reobserveTargets = () => {
    document
      .querySelectorAll<HTMLElement>(TRACKED_SELECTOR)
      .forEach((el) => resizeObserver.observe(el));
  };
  reobserveTargets();

  const mutationObserver = new MutationObserver(() => {
    reobserveTargets();
    scheduleUpdate();
  });
  mutationObserver.observe(document.body, { childList: true, subtree: true });

  scheduleUpdate();

  return {
    destroy() {
      scheduleUpdate.cancel();
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      document.removeEventListener("scroll", onDocumentScroll, {
        capture: true,
      });
      mutationObserver.disconnect();
      resizeObserver.disconnect();
      bar.remove();
    },
  };
}
