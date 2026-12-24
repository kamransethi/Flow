/**
 * Keeps drawing text sharp when the display's pixel ratio changes.
 *
 * Excalidraw caches every element as a bitmap drawn at
 * `window.devicePixelRatio × zoom` and redraws it only on a zoom, theme or
 * bound-text change, never on a pixel-ratio change. A VS Code webview can
 * report DPR 1 on first paint and 2 a moment later (or change it when the
 * window moves to another display, or with window zoom), which leaves 1x
 * bitmaps stretched over a 2x canvas: pixelated text until the user zooms.
 */
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

/** Calls `onChange` each time `win.devicePixelRatio` changes. Returns a disposer. */
export function watchDevicePixelRatio(
  onChange: () => void,
  win: Window = window,
): () => void {
  if (typeof win.matchMedia !== "function") return () => {};
  let query: MediaQueryList | null = null;
  const handle = () => {
    arm();
    onChange();
  };
  function arm(): void {
    query?.removeEventListener("change", handle);
    query = win.matchMedia(`(resolution: ${win.devicePixelRatio}dppx)`);
    query.addEventListener("change", handle);
  }
  arm();
  return () => query?.removeEventListener("change", handle);
}

/**
 * Re-passes shallow copies of every element. The bitmap cache is a WeakMap
 * keyed by element object, so each copy misses and is redrawn at the current
 * pixel ratio. Content is unchanged, so there is no undo entry and the
 * serialised scene (the dirty check) stays the same.
 */
export function redrawAtCurrentPixelRatio(
  api: Pick<
    ExcalidrawImperativeAPI,
    "getSceneElementsIncludingDeleted" | "updateScene"
  >,
): void {
  api.updateScene({
    elements: api.getSceneElementsIncludingDeleted().map((el) => ({ ...el })),
    captureUpdate: CaptureUpdateAction.NEVER,
  });
}
