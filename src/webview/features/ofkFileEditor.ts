import "../shared/layers.css";
/**
 * `.ofk` custom text editor entry (spec 168/276): mounts the shared
 * text-diagram workbench with the OpenFlowKit render adapter. The host
 * TextDocument is the source of truth for the explicit host save.
 */
import "../text-diagram-workbench/workbench.css";
import "../extensions/cliDiagram.css";
import "../extensions/diagramCardHeader.css";
import "../extensions/ofk.css";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import { initFlowTheme } from "../shared/flowTheme";
import { getVscodeApi } from "../utils/vscodeApi";
import {
  mountTextDiagramWorkbench,
  type TextDiagramWorkbenchHandle,
} from "../text-diagram-workbench/mountTextDiagramWorkbench";

export function mountOfkFileEditor(
  root: HTMLElement,
  initialText: string,
  fileName?: string,
): TextDiagramWorkbenchHandle {
  return mountTextDiagramWorkbench(root, {
    title: "OpenFlowKit",
    fileName: fileName ?? "",
    formatId: "ofk",
    label: "OpenFlowKit",
    mode: "file",
    source: initialText,
  });
}

declare global {
  interface Window {
    FLOW_OFK_INIT?: { text: string; fileName?: string; revision?: string };
  }
}

const init = window.FLOW_OFK_INIT;
if (init) {
  initFlowTheme(undefined);
  const api = getVscodeApi();
  if (api) window.vscode = api as NonNullable<Window["vscode"]>;
  const root = document.getElementById("root");
  if (root) {
    mountTextDiagramWorkbench(root, {
      title: "OpenFlowKit",
      fileName: init.fileName ?? "",
      formatId: "ofk",
      label: "OpenFlowKit",
      mode: "file",
      source: init.text,
      ...(init.revision ? { revision: init.revision } : {}),
    });
    postTypedMessage(MessageType.OFK_PANEL_READY, {});
  }
}
