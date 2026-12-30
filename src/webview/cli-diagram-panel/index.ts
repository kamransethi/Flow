/**
 * Preview-first custom editor for diagram files (.mmd, .d2, .dot, .gv):
 * the rendered preview opens first; Edit source reveals the editable source
 * pane beside it. The host's TextDocument is the source of truth. Mermaid
 * renders in the webview from the bundled runtime; CLI diagrams render on the
 * host. The OFK file editor reuses the same mount and shell.
 */
import "../shared/layers.css";
import "../extensions/cliDiagram.css";
import "./cli-diagram-panel.css";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import { initFlowTheme } from "../shared/flowTheme";
import {
  mountCliDiagramSvg,
  openCliDiagramDocs,
  requestCliDiagramRender,
} from "../shared/cliDiagramClient";
import { cliDiagramErrorModel } from "../shared/cliDiagramInstall";
import { renderMermaidSource } from "../shared/mermaidRender";
import {
  parseSvgMarkup,
  prepareForViewer,
} from "../diagram-viewer-panel/svgMarkup";
import { getVscodeApi } from "../utils/vscodeApi";
import {
  mountDiagramFileViewer,
  type DiagramFileRenderResult,
  type DiagramFileViewerAdapter,
  type DiagramFileViewerInit,
} from "./mountDiagramFileViewer";

export type CliDiagramPanelInit = DiagramFileViewerInit;

function createCliAdapter(init: CliDiagramPanelInit): DiagramFileViewerAdapter {
  return {
    async render(source, context): Promise<DiagramFileRenderResult> {
      if (init.formatId === "mermaid") {
        const outcome = await renderMermaidSource(source);
        if (!outcome.ok) {
          return {
            ok: false,
            error: {
              message: outcome.message,
              reason:
                outcome.reason ?? "Check the Mermaid source and try again.",
            },
          };
        }
        const svg = parseSvgMarkup(outcome.svg);
        if (!svg) {
          return {
            ok: false,
            error: {
              message: "Mermaid could not render this diagram",
              reason: "The rendered output was not a readable drawing.",
            },
          };
        }
        return {
          ok: true,
          mount(target) {
            // Inline (not an <img> data URL) so Mermaid's foreignObject labels
            // show; parseSvgMarkup already stripped active content.
            const size = prepareForViewer(svg);
            svg.setAttribute("width", String(size.width));
            svg.setAttribute("height", String(size.height));
            svg.classList.add("cli-diagram-svg");
            target.replaceChildren(svg);
          },
        };
      }
      const result = await requestCliDiagramRender(init.formatId, source, {
        recheck: context.recheck,
      });
      if (result.ok) {
        return {
          ok: true,
          mount(target) {
            mountCliDiagramSvg(target, result.svg);
          },
        };
      }
      const model = cliDiagramErrorModel(result.error, {
        onOpenDocs: () => openCliDiagramDocs(init.formatId),
        onCheckAgain: context.checkAgain,
        onRetryRender: context.retry,
      });
      return {
        ok: false,
        error: {
          message: model.message,
          reason: model.reason,
          hint: model.hint,
          detail: model.detail,
          actions: model.actions,
        },
      };
    },
  };
}

export function mountCliDiagramPanel(
  root: HTMLElement,
  init: CliDiagramPanelInit,
): { setText(text: string): void } {
  return mountDiagramFileViewer(root, init, createCliAdapter(init), {
    onDocumentChanged: (text) =>
      postTypedMessage(MessageType.CLI_DIAGRAM_DOCUMENT_CHANGED, { text }),
  });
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
  if (root) {
    const panel = mountCliDiagramPanel(root, init);
    window.addEventListener("message", (event: MessageEvent) => {
      const data = event.data as { type?: string; text?: unknown } | null;
      if (
        data?.type === MessageType.CLI_DIAGRAM_DOCUMENT_UPDATE &&
        typeof data.text === "string"
      ) {
        panel.setText(data.text);
      }
    });
  }
}
