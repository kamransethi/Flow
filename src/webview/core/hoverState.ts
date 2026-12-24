/**
 * Shared hover-preview state for link tooltips.
 *
 * Wikilinks (WikilinkNode), markdown links (linkPopover), and the tooltip
 * renderer (features/linkPreviewTooltip) all share one active-hover identity and one
 * dismiss timer. This module provides typed access so callers never touch
 * `window as unknown as Record<string, unknown>` and the naming is accurate.
 */

type HoverWindow = Window & {
  __linkHoverId?: string | null;
  __linkHoverRect?: DOMRect;
  __linkHoverEl?: HTMLElement | null;
  __linkDismissTimer?: ReturnType<typeof setTimeout> | null;
  __hashtagHoverTag?: string | null;
  __hashtagHoverRect?: DOMRect;
  __hashtagDismissTimer?: ReturnType<typeof setTimeout> | null;
};

function hw(): HoverWindow {
  return window as unknown as HoverWindow;
}

/** Record which link is currently hovered and where it sits on screen. */
export function setLinkHover(id: string, rect: DOMRect): void {
  hw().__linkHoverId = id;
  hw().__linkHoverRect = rect;
}

/**
 * Record the actual DOM anchor element currently hovered, so an action
 * triggered from the async tooltip (e.g. "Fix") can operate on the exact
 * occurrence the user was pointing at — not just its href, which may repeat
 * elsewhere in the document.
 */
export function setLinkHoverElement(el: HTMLElement | null): void {
  hw().__linkHoverEl = el;
}

/** Return the DOM anchor element for the currently-hovered link, or null. */
export function getLinkHoverElement(): HTMLElement | null {
  return hw().__linkHoverEl ?? null;
}

/** Clear the hover identity (call when the hover session ends). */
export function clearLinkHoverId(): void {
  hw().__linkHoverId = null;
}

/** Return the identifier/path of the currently-hovered link, or null. */
export function getLinkHoverId(): string | null {
  return hw().__linkHoverId ?? null;
}

/** Return the bounding rect of the currently-hovered link, or undefined. */
export function getLinkHoverRect(): DOMRect | undefined {
  return hw().__linkHoverRect;
}

/**
 * Cancel any in-flight dismiss timer.
 * Call this on link/tooltip mouseenter to keep the preview alive.
 */
export function cancelLinkDismiss(): void {
  const w = hw();
  if (w.__linkDismissTimer) {
    clearTimeout(w.__linkDismissTimer);
    w.__linkDismissTimer = null;
  }
}

/**
 * Schedule a dismiss callback.
 *
 * @param onDismiss  Called after the delay; should remove the tooltip and clear hover identity.
 * @param delayMs    Default 1200ms (link → tooltip transition); use 350ms for tooltip → gone.
 */
export function scheduleLinkDismiss(
  onDismiss: () => void,
  delayMs = 1200,
): void {
  hw().__linkDismissTimer = setTimeout(() => {
    hw().__linkDismissTimer = null;
    onDismiss();
  }, delayMs);
}

// ── Hashtag hover (the #tag preview tooltip) ─────────────────────────────
// Same shape as the link hover above: linkPopover records the hovered tag,
// the tag-preview tooltip (features/linkPreviewTooltip.ts) reads it when the
// host's TAG_PREVIEW reply arrives, and both share one dismiss timer.

/** Record which #tag is hovered and where it sits on screen. */
export function setHashtagHover(tag: string, rect: DOMRect): void {
  hw().__hashtagHoverTag = tag;
  hw().__hashtagHoverRect = rect;
}

/** Clear the hovered tag (the hover session ended). */
export function clearHashtagHover(): void {
  hw().__hashtagHoverTag = null;
}

/** The currently hovered #tag, or null. */
export function getHashtagHoverTag(): string | null {
  return hw().__hashtagHoverTag ?? null;
}

/** Bounding rect of the currently hovered #tag, or undefined. */
export function getHashtagHoverRect(): DOMRect | undefined {
  return hw().__hashtagHoverRect;
}

/** Cancel any in-flight tag-preview dismiss timer. */
export function cancelHashtagDismiss(): void {
  const w = hw();
  if (w.__hashtagDismissTimer) {
    clearTimeout(w.__hashtagDismissTimer);
    w.__hashtagDismissTimer = null;
  }
}

/** Schedule the tag-preview dismiss callback after `delayMs`. */
export function scheduleHashtagDismiss(
  onDismiss: () => void,
  delayMs: number,
): void {
  hw().__hashtagDismissTimer = setTimeout(() => {
    hw().__hashtagDismissTimer = null;
    onDismiss();
  }, delayMs);
}
