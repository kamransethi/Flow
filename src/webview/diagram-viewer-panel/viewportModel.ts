/**
 * Viewport maths for the diagram viewer tab (spec 170). A view is the scale
 * of the drawing and the screen position of its top-left corner; every
 * function is pure so the DOM layer only applies the result.
 */

export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface View {
  scale: number;
  /** Screen x of the drawing's left edge, in viewport pixels. */
  x: number;
  /** Screen y of the drawing's top edge, in viewport pixels. */
  y: number;
}

export interface Rect extends Point, Size {}

export const MIN_SCALE = 0.05;
export const MAX_SCALE = 8;
/** Space kept around the drawing at Fit. */
export const FIT_PADDING = 24;
/** Zoom levels offered by the readout menu. */
export const ZOOM_PRESETS: readonly number[] = [0.5, 1, 2, 4];
/** Factor of one `+` / `−` step. */
export const ZOOM_STEP = 1.25;

export function clampScale(scale: number): number {
  if (!Number.isFinite(scale) || scale <= 0) {
    return Number.isNaN(scale) ? 1 : MIN_SCALE;
  }
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

/** The whole drawing, centred, never enlarged past 100%. */
export function fitView(content: Size, viewport: Size): View {
  const availW = Math.max(1, viewport.width - 2 * FIT_PADDING);
  const availH = Math.max(1, viewport.height - 2 * FIT_PADDING);
  const raw = Math.min(
    availW / Math.max(1, content.width),
    availH / Math.max(1, content.height),
    1,
  );
  const scale = clampScale(raw);
  return {
    scale,
    x: (viewport.width - content.width * scale) / 2,
    y: (viewport.height - content.height * scale) / 2,
  };
}

/** Multiply the scale by `factor`, keeping the content under `at` fixed. */
export function zoomAt(view: View, factor: number, at: Point): View {
  const scale = clampScale(view.scale * factor);
  const ratio = scale / view.scale;
  return {
    scale,
    x: at.x - (at.x - view.x) * ratio,
    y: at.y - (at.y - view.y) * ratio,
  };
}

/** Set an absolute scale around the viewport centre. */
export function zoomTo(view: View, scale: number, viewport: Size): View {
  return zoomAt(view, clampScale(scale) / view.scale, {
    x: viewport.width / 2,
    y: viewport.height / 2,
  });
}

export function panBy(view: View, dx: number, dy: number): View {
  return { scale: view.scale, x: view.x + dx, y: view.y + dy };
}

/** Put the content point `target` at the centre of the viewport. */
export function centerOn(view: View, target: Point, viewport: Size): View {
  return {
    scale: view.scale,
    x: viewport.width / 2 - target.x * view.scale,
    y: viewport.height / 2 - target.y * view.scale,
  };
}

/** The visible part of the drawing, in content coordinates, clipped to it. */
export function minimapRect(view: View, content: Size, viewport: Size): Rect {
  const left = Math.max(0, -view.x / view.scale);
  const top = Math.max(0, -view.y / view.scale);
  const right = Math.min(content.width, (viewport.width - view.x) / view.scale);
  const bottom = Math.min(
    content.height,
    (viewport.height - view.y) / view.scale,
  );
  return {
    x: left,
    y: top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}

export function isWholeVisible(
  view: View,
  content: Size,
  viewport: Size,
): boolean {
  const r = minimapRect(view, content, viewport);
  const eps = 0.5;
  return (
    r.x <= eps &&
    r.y <= eps &&
    r.width >= content.width - eps &&
    r.height >= content.height - eps
  );
}

/** "100%" for a scale of 1. */
export function formatScale(scale: number): string {
  return `${Math.round(scale * 100)}%`;
}
