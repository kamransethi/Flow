/**
 * Scroll a Settings row into view and flash it, so a deep link or search
 * result shows exactly which setting it meant.
 */

export const ANCHOR_HIGHLIGHT_CLASS = "ui-setting-row-anchor-highlight";
export const ANCHOR_HIGHLIGHT_MS = 1800;

/** Rows carry `data-setting-key`; custom rows may only have `setting-<key>` as test id. */
export function findAnchorElement(
  root: ParentNode,
  key: string,
): HTMLElement | null {
  for (const el of root.querySelectorAll<HTMLElement>("[data-setting-key]")) {
    if (el.dataset.settingKey === key) return el;
  }
  for (const el of root.querySelectorAll<HTMLElement>("[data-testid]")) {
    if (el.dataset.testid === `setting-${key}`) return el;
  }
  return null;
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Returns a cleanup that removes the highlight early. Reduced motion jumps
 * instead of smooth-scrolling; the highlight is a static outline either way.
 */
export function revealAnchor(
  root: ParentNode,
  key: string,
): (() => void) | null {
  const el = findAnchorElement(root, key);
  if (!el) return null;
  el.scrollIntoView({
    block: "center",
    behavior: prefersReducedMotion() ? "auto" : "smooth",
  });
  el.classList.add(ANCHOR_HIGHLIGHT_CLASS);
  const timer = setTimeout(
    () => el.classList.remove(ANCHOR_HIGHLIGHT_CLASS),
    ANCHOR_HIGHLIGHT_MS,
  );
  return () => {
    clearTimeout(timer);
    el.classList.remove(ANCHOR_HIGHLIGHT_CLASS);
  };
}
