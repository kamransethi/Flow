/**
 * BPMN adapter for the generic modeler off-screen preview relay (spec 196).
 * This file stays part of the main editor bundle and must not import bpmn-js.
 */
import {
  MessageType,
  postTypedMessage,
  type WebviewToHostPayloadMap,
} from "../../shared/messageTypes";
import { DIAGRAM_FORMATS } from "../../shared/diagramRegistry.generated";
import { onHostMessage } from "../core/hostMessageRouter";
import {
  handleModelerRenderPreview,
  loadModelerPreviewApi,
  resetModelerPreviewLoader,
} from "../core/modelerPanelSync";
import type { FlowBpmnPreviewApi } from "./offscreenPreview";

const BPMN_FORMAT = DIAGRAM_FORMATS.find((format) => format.id === "bpmn");
const BPMN_MODELER =
  BPMN_FORMAT && "modeler" in BPMN_FORMAT ? BPMN_FORMAT.modeler : undefined;
const GLOBAL_NAME = BPMN_MODELER?.previewCodec ?? "flowBpmnPreview";

/** Load the bpmn-panel bundle into this page once; reuses the page's CSP nonce. */
export function loadBpmnPreviewApi(
  scriptUri: string,
  doc: Document = document,
): Promise<FlowBpmnPreviewApi> {
  return loadModelerPreviewApi(scriptUri, GLOBAL_NAME, doc, "BPMN");
}

/** Reset the cached loader; tests only. */
export function resetBpmnPreviewLoader(): void {
  resetModelerPreviewLoader(GLOBAL_NAME);
}

export async function handleBpmnRenderPreview(
  msg: { requestId: string; content: string; scriptUri: string },
  post: (message: unknown) => void,
  doc: Document = document,
): Promise<void> {
  await handleModelerRenderPreview({ ...msg, format: "bpmn" }, post, {
    globalName: GLOBAL_NAME,
    label: "BPMN",
    doc,
  });
}

onHostMessage(MessageType.MODELER_RENDER_PREVIEW, (msg) => {
  if (msg.format !== "bpmn") return;
  void handleBpmnRenderPreview(msg, (m) =>
    postTypedMessage(
      MessageType.MODELER_PANEL_PREVIEW,
      m as WebviewToHostPayloadMap[typeof MessageType.MODELER_PANEL_PREVIEW],
    ),
  );
});
