/**
 * Shared text-diagram workbench entry for linked text files
 * (`.mmd`/`.d2`/`.dot`/`.gv`/`.ofk`, spec 276): preview, split source pane,
 * live preview, problems, explicit Save and Open source in VS Code.
 */
import "../shared/layers.css";
import "../text-diagram-workbench/workbench.css";
import "../extensions/cliDiagram.css";
import "../extensions/diagramCardHeader.css";
import { MessageType } from "../../shared/messageTypes";
import { initFlowTheme } from "../shared/flowTheme";
import { getVscodeApi } from "../utils/vscodeApi";
import {
  mountDiagramFileViewer,
  type DiagramFileViewerInit,
} from "./mountDiagramFileViewer";

export type CliDiagramPanelInit = DiagramFileViewerInit;

export function mountCliDiagramPanel(
  root: HTMLElement,
  init: CliDiagramPanelInit,
) {
  return mountDiagramFileViewer(root, init);
}

declare global {
  interface Window {
    FLOW_CLI_DIAGRAM_INIT?: CliDiagramPanelInit;
  }
}

const init = window.FLOW_CLI_DIAGRAM_INIT;
if (init) {
  initFlowTheme(undefined);
  const api = getVscodeApi();
  if (api) window.vscode = api as NonNullable<Window["vscode"]>;
  const root = document.getElementById("root");
  if (root) mountCliDiagramPanel(root, init);
}

export { MessageType };
