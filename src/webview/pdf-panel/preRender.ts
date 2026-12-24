/**
 * Lets the PDF viewer draw more than one page ahead of the visible ones.
 *
 * pdf.js renders the visible pages, then exactly one page further in the
 * scroll direction, and has no option to change that. Its rendering queue
 * asks `getHighestPriority` for the next page whenever it goes idle, so
 * wrapping that method extends the look-ahead without forking pdf.js.
 *
 * pdf.js also keeps at most `max(10, 2 × visible + 1)` rendered pages and
 * destroys the oldest beyond that. Pre-rendering past that limit would evict
 * a page and then render it again, forever, so the look-ahead is capped to
 * fit inside the cache.
 */

/** pdf.js `DEFAULT_CACHE_SIZE` (web/pdf_viewer.js). */
const PDFJS_MIN_PAGE_CACHE = 10;

export const PRE_RENDER_MIN = 1;
export const PRE_RENDER_MAX = 8;

interface PageView {
  id: number;
}

interface VisiblePages {
  first?: { id: number };
  last?: { id: number };
  views: { view: PageView }[];
}

export interface RenderingQueueLike {
  getHighestPriority(
    visible: VisiblePages,
    views: PageView[],
    scrolledDown: boolean,
    preRenderExtra?: boolean,
    ignoreDetailViews?: boolean,
  ): PageView | null;
  isViewFinished(view: PageView): boolean;
}

export function clampPreRenderPages(value: unknown): number {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n)) return PRE_RENDER_MIN;
  return Math.min(PRE_RENDER_MAX, Math.max(PRE_RENDER_MIN, n));
}

/** How many pages ahead may be pre-rendered without overflowing pdf.js's cache. */
export function lookAheadFor(requested: number, visibleCount: number): number {
  const cache = Math.max(PDFJS_MIN_PAGE_CACHE, 2 * visibleCount + 1);
  return Math.max(0, Math.min(requested, cache - visibleCount - 1));
}

export function extendPreRendering(
  queue: RenderingQueueLike,
  pagesAhead: () => number,
): void {
  const base = queue.getHighestPriority.bind(queue);
  queue.getHighestPriority = (
    visible,
    views,
    scrolledDown,
    preRenderExtra,
    ignoreDetailViews,
  ) => {
    const next = base(
      visible,
      views,
      scrolledDown,
      preRenderExtra,
      ignoreDetailViews,
    );
    if (next || !visible.first || !visible.last) return next;
    const ahead = lookAheadFor(pagesAhead(), visible.views.length);
    for (let step = 1; step <= ahead; step++) {
      // Page ids are 1-based; `views` is 0-based.
      const index = scrolledDown
        ? visible.last.id - 1 + step
        : visible.first.id - 1 - step;
      const view = views[index];
      if (!view) break;
      if (!queue.isViewFinished(view)) return view;
    }
    return null;
  };
}
