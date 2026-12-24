/**
 * Entry point for the Drawing panel React bundle.
 * Reads init data injected by the drawing handler via window globals,
 * then mounts the drawing editor into #root.
 */

import "./excalidraw-panel.css";
import { createRoot } from "react-dom/client";
import { ExcalidrawApp } from "./ExcalidrawApp";
import { initFlowTheme } from "../shared/flowTheme";
import { getVscodeApi } from "../utils/vscodeApi";

declare global {
  interface Window {
    EXCALIDRAW_ASSET_PATH: string;
    FLOW_EXCALIDRAW_INIT: {
      snapshot: string;
      /** Mermaid source to convert into the initial scene (spec 104) — see ExcalidrawApp. */
      mermaidSource?: string;
      requestId: string;
      theme: string;
      /** "file" for the .excalidraw custom editor; "block" from a note. */
      mode?: "file" | "block";
    };
  }
}

const { snapshot, mermaidSource, requestId, theme, mode } =
  window.FLOW_EXCALIDRAW_INIT;

initFlowTheme(theme);
const api = getVscodeApi();
if (api) window.vscode = api as NonNullable<Window["vscode"]>;

const container = document.getElementById("root");
if (!container) throw new Error("Drawing panel: #root element not found");

createRoot(container).render(
  <ExcalidrawApp
    snapshot={snapshot}
    mermaidSource={mermaidSource}
    requestId={requestId}
    theme={theme}
    mode={mode}
  />,
);
