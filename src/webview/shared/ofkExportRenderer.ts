/**
 * The seam between the export collector (webview/utils) and the OpenFlowKit
 * host-render client (webview/extensions), which utils may not import. The
 * client registers itself when the OFK extension loads (spec 168, R6).
 */

import type { OfkRenderResult } from "../../shared/ofkTypes";

type OfkExportRender = (
  source: string,
  view: string | null,
  theme: "light",
) => Promise<OfkRenderResult>;

let renderer: OfkExportRender | null = null;

export function setOfkExportRenderer(fn: OfkExportRender): void {
  renderer = fn;
}

/** A light-theme render from the host; null when no OFK extension is loaded. */
export function renderOfkForExport(
  source: string,
  view: string | null,
): Promise<OfkRenderResult> | null {
  return renderer ? renderer(source, view, "light") : null;
}
