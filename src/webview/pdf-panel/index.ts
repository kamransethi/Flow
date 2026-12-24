/**
 * Entry point for the PDF viewer bundle (`dist/pdf-panel.js`).
 * Reads the init block injected by pdfPanelHtml.ts, then waits for the host to
 * send the PDF bytes.
 */

import "./pdf-panel.css";
import "../shared/fonts.css";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import { initFlowTheme } from "../shared/flowTheme";
import { getVscodeApi } from "../utils/vscodeApi";
import { PdfViewerApp, type PdfViewerConfig } from "./pdfViewerApp";

declare global {
  interface Window {
    FLOW_PDF_INIT: PdfViewerConfig & { title: string; theme: string };
  }
}

const init = window.FLOW_PDF_INIT;
initFlowTheme(init.theme);

const api = getVscodeApi();
if (api) window.vscode = api as NonNullable<Window["vscode"]>;

const root = document.getElementById("root");
if (!root) throw new Error("Flow PDF panel: #root element not found");

const app = new PdfViewerApp(root, init, {
  onExternalLink: (url) =>
    postTypedMessage(MessageType.PDF_PANEL_OPEN_LINK, { url }),
  onDirty: () => postTypedMessage(MessageType.PDF_PANEL_DIRTY, {}),
  onDocInfo: (info) => postTypedMessage(MessageType.PDF_PANEL_DOC_INFO, info),
});

function toBytes(data: ArrayBuffer | ArrayBufferView): Uint8Array {
  if (data instanceof Uint8Array) return data;
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  return new Uint8Array(data);
}

async function answerSaveRequest(requestId: string): Promise<void> {
  try {
    const bytes = await app.serialize();
    postTypedMessage(MessageType.PDF_PANEL_SAVE_RESULT, { requestId, bytes });
  } catch (err) {
    postTypedMessage(MessageType.PDF_PANEL_SAVE_RESULT, {
      requestId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

window.addEventListener("message", (event: MessageEvent) => {
  const msg = event.data as {
    type?: string;
    bytes?: ArrayBuffer | ArrayBufferView;
    fragment?: string;
    message?: string;
    preRenderPages?: number;
    reload?: boolean;
    requestId?: string;
  };
  switch (msg?.type) {
    case MessageType.PDF_PANEL_LOAD: {
      if (!msg.bytes) return;
      if (msg.preRenderPages !== undefined) {
        app.setPreRenderPages(msg.preRenderPages);
      }
      const fragment = msg.reload
        ? app.currentPageFragment
        : (msg.fragment ?? "");
      void app.load(toBytes(msg.bytes), fragment);
      break;
    }
    case MessageType.PDF_PANEL_GOTO:
      app.applyFragment(msg.fragment ?? "");
      break;
    case MessageType.PDF_PANEL_SETTINGS:
      app.setPreRenderPages(msg.preRenderPages);
      break;
    case MessageType.PDF_PANEL_SAVE_REQUEST:
      if (msg.requestId) void answerSaveRequest(msg.requestId);
      break;
    case MessageType.PDF_PANEL_ERROR:
      app.showError(msg.message ?? "This PDF could not be opened.");
      break;
  }
});

window.addEventListener("pagehide", () => void app.destroy());

postTypedMessage(MessageType.PDF_PANEL_READY, {});
