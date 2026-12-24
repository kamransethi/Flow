/**
 * Entry point for the diagram viewer bundle (`dist/diagram-viewer.js`, spec
 * 170, widened in spec 215). Reads the snapshot injected by
 * diagramViewerPanel.ts and mounts it.
 */

import "./diagram-viewer.css";
import "../shared/fonts.css";
import { initFlowTheme } from "../shared/flowTheme";
import { getVscodeApi } from "../utils/vscodeApi";
import { mountDiagramViewer, type DiagramViewerInit } from "./diagramViewerApp";

declare global {
  interface Window {
    FLOW_DIAGRAM_VIEWER_INIT: DiagramViewerInit & { theme: string };
  }
}

const init = window.FLOW_DIAGRAM_VIEWER_INIT;
initFlowTheme(init.theme);

const api = getVscodeApi();
if (api) window.vscode = api as NonNullable<Window["vscode"]>;

const root = document.getElementById("root");
if (!root) throw new Error("Flow diagram viewer: #root element not found");

const viewer = mountDiagramViewer(root, init);
window.addEventListener("pagehide", () => viewer.destroy());
