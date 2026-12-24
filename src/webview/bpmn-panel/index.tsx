/**
 * Entry point of the bpmn-panel bundle.
 *
 * - Panel mode (the host set FLOW_BPMN_INIT): mount the editor.
 * - Library mode (no FLOW_BPMN_INIT; loaded into the main editor webview by
 *   previewLoader.ts): only publish `window.flowBpmnPreview` for off-screen
 *   SVG rendering. The panel module is imported lazily so nothing in it runs.
 */
import "./bpmn-panel.css";
import "./bpmn-dark.css";
import { renderBpmnSvgOffscreen } from "./offscreenPreview";
import type { BpmnPanelInit } from "./mountBpmnPanel";

declare global {
  interface Window {
    FLOW_BPMN_INIT?: BpmnPanelInit;
  }
}

const init = window.FLOW_BPMN_INIT;
if (init) {
  void import("./mountBpmnPanel").then((m) => m.mountBpmnPanel(init));
} else {
  window.flowBpmnPreview = {
    renderSvg: (xml) => renderBpmnSvgOffscreen(xml),
  };
}
