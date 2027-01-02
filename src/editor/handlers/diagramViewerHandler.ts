/**
 * OPEN_DIAGRAM_VIEWER (spec 170, widened in spec 215): a diagram card asks to
 * show its rendered SVG in a pan/zoom/scroll tab beside the note.
 */

import type * as vscode from "vscode";
import { logWarn } from "../../core/logger";
import { MessageType } from "../../shared/messageTypes";
import { isDiagramViewerFormatId } from "../../shared/diagramFormats";
import type { DiagramFormatId } from "../../shared/diagramRegistry.generated";
import {
  notifyDiagramViewerApplyResult,
  openDiagramViewer,
} from "../diagramViewerPanel";
import type { HostPlugin } from "../hostPlugin";
import type { MessageRouter } from "../messageRouter";

/** Largest snapshot accepted (characters); larger drawings are refused. */
export const DIAGRAM_VIEWER_MAX_SVG = 20_000_000;

export function registerDiagramViewerHandler(
  router: MessageRouter,
  extensionUri: vscode.Uri,
): void {
  router.register(MessageType.OPEN_DIAGRAM_VIEWER, (m, ctx) => {
    const { kind, index, svg, source, filePath, editorLabel } = m;
    if (
      typeof kind !== "string" ||
      !isDiagramViewerFormatId(kind) ||
      typeof index !== "number" ||
      !Number.isInteger(index) ||
      index < 1 ||
      typeof svg !== "string" ||
      svg.length === 0
    ) {
      return;
    }
    if (svg.length > DIAGRAM_VIEWER_MAX_SVG) {
      logWarn(
        "[Diagram viewer]",
        `Drawing too large to open (${svg.length} characters)`,
      );
      return;
    }
    openDiagramViewer(extensionUri, {
      documentUri: ctx.document.uri,
      kind: kind as DiagramFormatId,
      index,
      svg,
      ...(typeof source === "string" ? { source } : {}),
      ...(typeof filePath === "string" && filePath ? { filePath } : {}),
      ...(typeof editorLabel === "string" && editorLabel
        ? { editorLabel }
        : {}),
      editorWebview: ctx.webview,
    });
  });
  router.register(MessageType.DIAGRAM_VIEWER_APPLY_RESULT, (m, ctx) => {
    if (
      typeof m.kind !== "string" ||
      !isDiagramViewerFormatId(m.kind) ||
      typeof m.index !== "number" ||
      typeof m.ok !== "boolean"
    ) {
      return;
    }
    notifyDiagramViewerApplyResult(ctx.document.uri, m.kind, m.index, m.ok);
  });
}

export const plugin: HostPlugin = {
  register(router, ctx) {
    registerDiagramViewerHandler(router, ctx.extensionContext.extensionUri);
  },
};
