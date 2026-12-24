/**
 * Stateful editor-level view API — zoom.
 * Extracted from BubbleMenuView.ts so callers avoid importing toolbar DOM.
 */
import { emitExtensionEvent } from "./extensionEventBus";

/** Current editor zoom level (default 0.9 = 90% for comfortable reading baseline) */
let editorZoomLevel = 0.9;

const ZOOM_MIN = 0.7;
const ZOOM_MAX = 1.5;

export function setEditorZoom(level: number, persist = true) {
  // Clamp and round to avoid floating point drift
  const clamped =
    Math.round(Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, level)) * 100) / 100;
  editorZoomLevel = clamped;
  const editorEl = document.querySelector(".markdown-editor") as HTMLElement;
  if (editorEl) {
    editorEl.style.zoom = String(clamped);
  }
  if (persist) {
    emitExtensionEvent("updateSetting", {
      key: "flow.editorZoomLevel",
      value: clamped,
    });
  }
}

export function getEditorZoom(): number {
  return editorZoomLevel;
}
