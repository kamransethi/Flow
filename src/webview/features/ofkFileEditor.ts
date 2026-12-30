/**
 * `.ofk` file viewer: the OpenFlowKit render adapter mounted in the same
 * preview-first viewer shell/DNA as the Mermaid, D2 and Graphviz file viewers.
 * The host's TextDocument is the source of truth; edits go out as
 * OFK_DOCUMENT_CHANGED (debounced) and OFK_DOCUMENT_UPDATE pushes external
 * changes in without a reload.
 */
import "../shared/layers.css";
import "../extensions/cliDiagram.css";
import "../cli-diagram-panel/cli-diagram-panel.css";
import "../extensions/ofk.css";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import { requestOfkRender } from "../extensions/ofkRenderClient";
import { mountOfkSvg } from "../extensions/ofkSvg";
import { getFlowTheme, initFlowTheme } from "../shared/flowTheme";
import { getVscodeApi } from "../utils/vscodeApi";
import {
  mountDiagramFileViewer,
  type DiagramFileRenderResult,
  type DiagramFileViewerAdapter,
} from "../cli-diagram-panel/mountDiagramFileViewer";

function createOfkAdapter(): DiagramFileViewerAdapter {
  let view: string | null = null;
  return {
    setView(next: string): void {
      view = next;
    },
    async render(source, context): Promise<DiagramFileRenderResult> {
      const result = await requestOfkRender(source, view, getFlowTheme());
      if (result.svg) {
        view = result.view ?? view;
        return {
          ok: true,
          views: result.views,
          view: result.view ?? view,
          problems: result.problems,
          mount(target) {
            mountOfkSvg(target, result.svg ?? "");
          },
        };
      }
      const first =
        result.problems.find((p) => p.severity === "error") ??
        result.problems[0];
      return {
        ok: false,
        views: result.views,
        view: result.view ?? view,
        problems: result.problems,
        error: {
          message: "OpenFlowKit could not render this diagram",
          reason: first
            ? `Line ${first.line}: ${first.message}`
            : (result.unavailable ?? "Nothing to draw"),
          hint: "Fix the source and try again.",
          actions: [
            {
              label: "Retry",
              variant: "secondary",
              onClick: context.retry,
            },
          ],
        },
      };
    },
  };
}

export function mountOfkFileEditor(
  root: HTMLElement,
  initialText: string,
  fileName?: string,
): { setText(text: string): void } {
  return mountDiagramFileViewer(
    root,
    {
      formatId: "ofk",
      label: "OpenFlowKit",
      fileName,
      text: initialText,
    },
    createOfkAdapter(),
    {
      onDocumentChanged: (text) =>
        postTypedMessage(MessageType.OFK_DOCUMENT_CHANGED, { text }),
    },
  );
}

declare global {
  interface Window {
    FLOW_OFK_INIT?: { text: string; fileName?: string };
  }
}

const init = window.FLOW_OFK_INIT;
if (init) {
  initFlowTheme(undefined);
  const api = getVscodeApi();
  if (api) window.vscode = api as NonNullable<Window["vscode"]>;
  const root = document.getElementById("root");
  if (root) {
    const editor = mountOfkFileEditor(root, init.text, init.fileName);
    window.addEventListener("message", (event: MessageEvent) => {
      const data = event.data as { type?: string; text?: unknown } | null;
      if (
        data?.type === MessageType.OFK_DOCUMENT_UPDATE &&
        typeof data.text === "string"
      ) {
        editor.setText(data.text);
      }
    });
    postTypedMessage(MessageType.OFK_PANEL_READY, {});
  }
}
