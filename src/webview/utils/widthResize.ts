// Session-only width resize for an aspect-ratio-locked block (e.g. a diagram
// preview). Same drag model as the image resize handle in customImage.ts
// (mousedown on the corner, document mousemove/mouseup), plus keyboard support.
// Nothing is persisted: the caller only receives the new width.

/** Smallest width a resized block may reach, in CSS pixels. */
export const RESIZE_MIN_WIDTH = 120;

/** Keyboard step in CSS pixels; Shift multiplies it by RESIZE_KEY_STEP_LARGE_FACTOR. */
export const RESIZE_KEY_STEP = 20;
export const RESIZE_KEY_STEP_LARGE_FACTOR = 5;

/** Clamps `width` to [min, max]. A max below min yields min. */
export function clampResizeWidth(
  width: number,
  max: number,
  min: number = RESIZE_MIN_WIDTH,
): number {
  if (!Number.isFinite(width)) return min;
  return Math.min(Math.max(width, min), Math.max(max, min));
}

/** Width after dragging the corner `deltaX` pixels from `startWidth`. */
export function widthAfterDrag(
  startWidth: number,
  deltaX: number,
  max: number,
  min: number = RESIZE_MIN_WIDTH,
): number {
  return clampResizeWidth(startWidth + deltaX, max, min);
}

/**
 * Widest `target` may get: the content width of the surrounding editor column
 * minus whatever chrome (card padding, borders) sits between the column and
 * the target. Unlike the parent's width this does NOT shrink when the target
 * shrinks, so a block that hugs its content can still be enlarged again.
 * Returns Infinity when there is no column (nothing to bound against).
 */
export function columnMaxWidth(
  target: HTMLElement,
  columnSelector = ".ProseMirror",
  blockSelector = ".drawing-block-wrapper",
): number {
  const column = target.closest<HTMLElement>(columnSelector);
  if (!column) return Infinity;
  const style = getComputedStyle(column);
  const padding =
    (parseFloat(style.paddingLeft) || 0) +
    (parseFloat(style.paddingRight) || 0);
  const content = column.clientWidth - padding;
  const block = target.closest<HTMLElement>(blockSelector);
  const chrome = block
    ? Math.max(
        0,
        block.getBoundingClientRect().width -
          target.getBoundingClientRect().width,
      )
    : 0;
  return Math.max(0, content - chrome);
}

/** Signed keyboard delta for a key, or null when the key does not resize. */
export function keyResizeDelta(key: string, shiftKey: boolean): number | null {
  const step = shiftKey
    ? RESIZE_KEY_STEP * RESIZE_KEY_STEP_LARGE_FACTOR
    : RESIZE_KEY_STEP;
  if (key === "ArrowRight" || key === "ArrowUp") return step;
  if (key === "ArrowLeft" || key === "ArrowDown") return -step;
  return null;
}

export interface WidthResizeOptions {
  /** Element whose width is being changed (the handle is appended to it). */
  target: HTMLElement;
  /** Accessible name for the handle. */
  label: string;
  /** Upper bound in px; defaults to the target's parent width. */
  getMaxWidth?: () => number;
  /** Called with each new clamped width. */
  onResize: (width: number) => void;
  min?: number;
}

export interface WidthResizeHandle {
  handle: HTMLElement;
  dispose: () => void;
}

/** Appends a bottom-right resize handle to `target`. Idempotent dispose. */
export function attachWidthResize(opts: WidthResizeOptions): WidthResizeHandle {
  const { target, label, onResize } = opts;
  const min = opts.min ?? RESIZE_MIN_WIDTH;
  const maxWidth = () =>
    opts.getMaxWidth?.() ?? target.parentElement?.clientWidth ?? Infinity;
  const currentWidth = () =>
    target.getBoundingClientRect().width || target.clientWidth;

  const handle = document.createElement("div");
  handle.className = "width-resize-handle";
  handle.setAttribute("role", "separator");
  handle.setAttribute("aria-orientation", "vertical");
  handle.setAttribute("aria-label", label);
  handle.tabIndex = 0;
  handle.contentEditable = "false";
  target.appendChild(handle);

  let startX = 0;
  let startWidth = 0;
  let current = 0;

  const publish = (width: number) => {
    current = width;
    handle.setAttribute("aria-valuenow", String(Math.round(width)));
    onResize(width);
  };

  const onMouseMove = (e: MouseEvent) => {
    publish(widthAfterDrag(startWidth, e.clientX - startX, maxWidth(), min));
  };
  const stopDrag = () => {
    document.removeEventListener("mousemove", onMouseMove);
    document.removeEventListener("mouseup", stopDrag);
  };
  const onMouseDown = (e: MouseEvent) => {
    if (e.button !== 0) return;
    startX = e.clientX;
    startWidth = currentWidth();
    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", stopDrag);
    // Keep the card's double-click, text selection and ProseMirror selection out of it.
    e.preventDefault();
    e.stopPropagation();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const delta = keyResizeDelta(e.key, e.shiftKey);
    if (delta === null) return;
    publish(
      clampResizeWidth((current || currentWidth()) + delta, maxWidth(), min),
    );
    e.preventDefault();
    e.stopPropagation();
  };
  const swallow = (e: Event) => e.stopPropagation();

  handle.addEventListener("mousedown", onMouseDown);
  handle.addEventListener("keydown", onKeyDown);
  handle.addEventListener("dblclick", swallow);
  handle.addEventListener("click", swallow);

  let disposed = false;
  return {
    handle,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      stopDrag();
      handle.removeEventListener("mousedown", onMouseDown);
      handle.removeEventListener("keydown", onKeyDown);
      handle.removeEventListener("dblclick", swallow);
      handle.removeEventListener("click", swallow);
      handle.remove();
    },
  };
}
