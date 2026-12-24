/**
 * Entry point for the Office Open XML viewer bundle (`dist/office-panel.js`).
 * Reads the init block injected by officePanelHtml.ts, then waits for the host
 * to send the document bytes (spec 180).
 */

import "./office-panel.css";
import "../shared/fonts.css";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import type { OfficeFileType } from "../../shared/payloads/officePayloads";
import { initFlowTheme } from "../shared/flowTheme";
import { getVscodeApi } from "../utils/vscodeApi";
import { OfficeViewerApp, type OfficeViewerConfig } from "./officeViewerApp";

declare global {
  interface Window {
    FLOW_OFFICE_INIT: OfficeViewerConfig & { theme: string };
  }
}

const init = window.FLOW_OFFICE_INIT;
initFlowTheme(init.theme);

const api = getVscodeApi();
if (api) window.vscode = api as NonNullable<Window["vscode"]>;

const root = document.getElementById("root");
if (!root) throw new Error("Flow Office panel: #root element not found");

const app = new OfficeViewerApp(root, init);

function toBytes(data: ArrayBuffer | ArrayBufferView): Uint8Array {
  if (data instanceof Uint8Array) return data;
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  return new Uint8Array(data);
}

window.addEventListener("message", (event: MessageEvent) => {
  const msg = event.data as {
    type?: string;
    bytes?: ArrayBuffer | ArrayBufferView;
    fileName?: string;
    fileType?: OfficeFileType;
    error?: string;
  };
  if (msg?.type !== MessageType.OFFICE_PANEL_LOAD) return;
  const fileName = msg.fileName ?? "document";
  if (typeof msg.error === "string") {
    app.showError(msg.error, "This document could not be opened");
    return;
  }
  if (!msg.bytes || (msg.fileType !== "docx" && msg.fileType !== "pptx")) {
    app.showError(
      "The document data was not received.",
      "This document could not be opened",
    );
    return;
  }
  void app.load(toBytes(msg.bytes), msg.fileType, fileName);
});

window.addEventListener("pagehide", () => app.destroy());

postTypedMessage(MessageType.OFFICE_PANEL_READY, {});
