/**
 * Wide-page margins (spec 215): when the page card is wider than the
 * configured threshold, the side and top/bottom padding grow to the configured
 * roomy values; narrower pages keep the compact CSS defaults.
 */

export interface PageMarginSettings {
  threshold: number;
  side: number;
  top: number;
}

export const DEFAULT_PAGE_MARGIN_SETTINGS: PageMarginSettings = {
  threshold: 1000,
  side: 96,
  top: 64,
};

/** Pure rule: a page wider than `threshold` px gets the roomy margins. */
export function isWidePage(pageWidth: number, threshold: number): boolean {
  return pageWidth > threshold;
}

let settings: PageMarginSettings = { ...DEFAULT_PAGE_MARGIN_SETTINGS };
let observer: ResizeObserver | null = null;
let observed: HTMLElement | null = null;

function apply(paper: HTMLElement): void {
  if (isWidePage(paper.clientWidth, settings.threshold)) {
    paper.dataset.pageMargins = "wide";
    paper.style.setProperty("--page-pad-side", `${settings.side}px`);
    paper.style.setProperty("--page-pad-top", `${settings.top}px`);
    paper.style.setProperty("--page-pad-bottom", `${settings.top}px`);
  } else {
    delete paper.dataset.pageMargins;
    paper.style.removeProperty("--page-pad-side");
    paper.style.removeProperty("--page-pad-top");
    paper.style.removeProperty("--page-pad-bottom");
  }
}

/** Find the current paper card and keep its margins in sync with its width. */
export function observePageMargins(): void {
  const paper = document.querySelector<HTMLElement>(".editor-paper");
  if (!paper) return;
  if (observed !== paper) {
    observer?.disconnect();
    observed = paper;
    observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => apply(paper));
    observer?.observe(paper);
  }
  apply(paper);
}

/** Store the configured values and re-apply them to the mounted page. */
export function updatePageMarginSettings(
  next: Partial<PageMarginSettings>,
): void {
  settings = {
    threshold:
      typeof next.threshold === "number" ? next.threshold : settings.threshold,
    side: typeof next.side === "number" ? next.side : settings.side,
    top: typeof next.top === "number" ? next.top : settings.top,
  };
  if (observed) apply(observed);
}

/** Test hook: forget the observer and stored settings. */
export function resetPageMarginsForTest(): void {
  observer?.disconnect();
  observer = null;
  observed = null;
  settings = { ...DEFAULT_PAGE_MARGIN_SETTINGS };
}
