/**
 * BPMN off-screen SVG renderer. The hidden-host protocol lives in the generic
 * modeler core; this adapter supplies the bpmn-js Viewer.
 */
import {
  MODELER_OFFSCREEN_HOST_STYLE,
  renderModelerSvgOffscreen,
  type CreateSvgRenderer,
} from "../core/modelerPanelSync";

export interface FlowBpmnPreviewApi {
  renderSvg(xml: string): Promise<string>;
}

declare global {
  interface Window {
    /** Published by the bpmn-panel bundle in library mode (no FLOW_BPMN_INIT). */
    flowBpmnPreview?: FlowBpmnPreviewApi;
  }
}

export const OFFSCREEN_HOST_STYLE = MODELER_OFFSCREEN_HOST_STYLE;

const defaultCreateRenderer: CreateSvgRenderer = async (container) => {
  const Viewer = (await import("bpmn-js/lib/Viewer")).default;
  return new Viewer({ container });
};

export async function renderBpmnSvgOffscreen(
  xml: string,
  createRenderer: CreateSvgRenderer = defaultCreateRenderer,
  doc: Document = document,
): Promise<string> {
  return renderModelerSvgOffscreen(xml, createRenderer, {
    doc,
    hostClass: "bpmn-offscreen-render",
  });
}
