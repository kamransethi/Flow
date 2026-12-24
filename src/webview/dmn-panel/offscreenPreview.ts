/**
 * DMN off-screen DRD SVG renderer. The hidden-host protocol lives in the
 * generic modeler core; this adapter supplies the dmn-js Viewer.
 */
import {
  MODELER_OFFSCREEN_HOST_STYLE,
  renderModelerSvgOffscreen,
  type CreateSvgRenderer,
} from "../core/modelerPanelSync";
import type { DmnManagerLike, DmnViewerLike } from "./dmnTypes";

export interface FlowDmnPreviewApi {
  renderSvg(xml: string): Promise<string>;
}

declare global {
  interface Window {
    /** Published by the dmn-panel bundle in library mode (no FLOW_DMN_INIT). */
    flowDmnPreview?: FlowDmnPreviewApi;
  }
}

export const OFFSCREEN_HOST_STYLE = MODELER_OFFSCREEN_HOST_STYLE;

const defaultCreateRenderer: CreateSvgRenderer = async (container) => {
  const Viewer = (await import("dmn-js/lib/Viewer")).default;
  const manager = new Viewer({ container }) as unknown as DmnManagerLike;
  return {
    importXML: (xml) => manager.importXML(xml),
    saveSVG: async () => {
      const viewer = manager.getActiveViewer() as DmnViewerLike | undefined;
      if (!viewer?.saveSVG) {
        throw new Error("This decision model has no diagram to preview.");
      }
      return viewer.saveSVG();
    },
    destroy: () => manager.destroy(),
  };
};

export async function renderDmnSvgOffscreen(
  xml: string,
  createRenderer: CreateSvgRenderer = defaultCreateRenderer,
  doc: Document = document,
): Promise<string> {
  return renderModelerSvgOffscreen(xml, createRenderer, {
    doc,
    hostClass: "dmn-offscreen-render",
  });
}
