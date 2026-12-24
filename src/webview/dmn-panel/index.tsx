/**
 * Entry point of the dmn-panel bundle.
 *
 * - Panel mode (the host set FLOW_DMN_INIT): mount the editor.
 * - Library mode (no FLOW_DMN_INIT; loaded into the main editor webview by
 *   previewLoader.ts): only publish `window.flowDmnPreview` for off-screen
 *   SVG rendering. The panel module is imported lazily so nothing in it runs.
 */
import "./dmn-panel.css";
import "./dmn-dark.css";
import { renderDmnSvgOffscreen } from "./offscreenPreview";
import type { DmnPanelInit } from "./mountDmnPanel";

declare global {
  interface Window {
    FLOW_DMN_INIT?: DmnPanelInit;
  }
}

const init = window.FLOW_DMN_INIT;
if (init) {
  void import("./mountDmnPanel").then((m) => m.mountDmnPanel(init));
} else {
  window.flowDmnPreview = {
    renderSvg: (content) => renderDmnSvgOffscreen(content),
  };
}
