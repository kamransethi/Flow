/**
 * DMN adapter for the generic modeler off-screen preview relay (spec 198).
 * This file stays part of the main editor bundle and must not import dmn-js.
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
import type { FlowDmnPreviewApi } from "./offscreenPreview";

const DMN_FORMAT = DIAGRAM_FORMATS.find((format) => format.id === "dmn");
const DMN_MODELER =
  DMN_FORMAT && "modeler" in DMN_FORMAT ? DMN_FORMAT.modeler : undefined;
const GLOBAL_NAME = DMN_MODELER?.previewCodec ?? "flowDmnPreview";

/** Load the dmn-panel bundle into this page once; reuses the page's CSP nonce. */
export function loadDmnPreviewApi(
  scriptUri: string,
  doc: Document = document,
): Promise<FlowDmnPreviewApi> {
  return loadModelerPreviewApi(scriptUri, GLOBAL_NAME, doc, "DMN");
}

/** Reset the cached loader; tests only. */
export function resetDmnPreviewLoader(): void {
  resetModelerPreviewLoader(GLOBAL_NAME);
}

export async function handleDmnRenderPreview(
  msg: { requestId: string; content: string; scriptUri: string },
  post: (message: unknown) => void,
  doc: Document = document,
): Promise<void> {
  await handleModelerRenderPreview({ ...msg, format: "dmn" }, post, {
    globalName: GLOBAL_NAME,
    label: "DMN",
    doc,
  });
}

onHostMessage(MessageType.MODELER_RENDER_PREVIEW, (msg) => {
  if (msg.format !== "dmn") return;
  void handleDmnRenderPreview(msg, (m) =>
    postTypedMessage(
      MessageType.MODELER_PANEL_PREVIEW,
      m as WebviewToHostPayloadMap[typeof MessageType.MODELER_PANEL_PREVIEW],
    ),
  );
});
