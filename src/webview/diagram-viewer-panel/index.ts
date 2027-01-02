/**
 * Entry point for inline text-diagram tabs (`dist/diagram-viewer.js`, spec
 * 170/276): mounts the shared text-diagram workbench in split mode from the
 * snapshot the note card injects.
 */
import "../shared/layers.css";
import "../text-diagram-workbench/workbench.css";
import "../extensions/cliDiagram.css";
import "../extensions/diagramCardHeader.css";
import { initFlowTheme } from "../shared/flowTheme";
import { getVscodeApi } from "../utils/vscodeApi";
import { mountDiagramViewer, type DiagramViewerInit } from "./diagramViewerApp";

declare global {
  interface Window {
    FLOW_DIAGRAM_VIEWER_INIT?: DiagramViewerInit & { theme: string };
  }
}

const init = window.FLOW_DIAGRAM_VIEWER_INIT;
if (init) {
  initFlowTheme(init.theme);
  const api = getVscodeApi();
  if (api) window.vscode = api as NonNullable<Window["vscode"]>;
  const root = document.getElementById("root");
  if (!root) throw new Error("Flow diagram viewer: #root element not found");
  const viewer = mountDiagramViewer(root, init);
  window.addEventListener("pagehide", () => viewer.destroy());
}
