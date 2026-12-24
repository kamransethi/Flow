// src/webview/extensions/contentRenderers/mermaidRenderer.ts
// Linked `.mmd` files in a note: `![Flow](media/flow.mmd)` shows the Mermaid
// preview through the same embed card as the ```mermaid fence. The fence
// itself belongs to the `mermaid` TipTap node (fenceOwnedElsewhere).
import { MessageType, postTypedMessage } from "../../../shared/messageTypes";
import { disposeEmbedCards } from "../../core/uiDomEmbedCard";
import { MERMAID_SCHEME_EVENT } from "../../shared/mermaidScheme";
import {
  mountMermaidSvg,
  renderMermaidSource,
  type MermaidErrorInfo,
} from "../mermaid";
import { registerRenderer } from "./index";
import {
  copySvgAction,
  createRendererCard,
  openEditorLabel,
  requestOpenEditor,
  saveSvgAction,
} from "./rendererCard";
import type { ContentRenderer, ExternalRenderContext } from "./types";

function errorOptions(info: MermaidErrorInfo) {
  return {
    message: "Mermaid could not render this diagram",
    reason: info.line ? `Line ${info.line}: ${info.summary}` : info.summary,
    hint: "Fix the source file, then the preview renders again.",
    detail: info.detail !== info.summary ? info.detail : undefined,
  };
}

export const mermaidRenderer: ContentRenderer = {
  format: "mermaid",
  fileExtension: ".mmd",
  label: "Mermaid diagram",
  requiresExternal: true,
  fenceOwnedElsewhere: true,

  parseContent(raw: string): unknown {
    return raw || null;
  },

  renderPreview(
    content: unknown,
    filePath?: string | null,
    context?: ExternalRenderContext,
  ): HTMLElement {
    const source = typeof content === "string" ? content : "";
    let svg: string | null = null;
    const card = createRendererCard({
      type: "mermaid",
      label: "Mermaid diagram",
      openEditorLabel: openEditorLabel("Mermaid source"),
      context,
      viewer: {
        kind: "mermaid",
        index: context?.diagramIndex ?? 1,
        filePath,
        editorLabel: openEditorLabel("text editor"),
        getSvg: () => svg,
      },
      copy: {
        label: "Copy Mermaid source",
        getText: () => (source.trim() ? source : null),
        disabledReason: "The diagram is empty",
      },
      exportActions: () => [
        copySvgAction(svg),
        saveSvgAction(svg, filePath, context, "diagram"),
      ],
    });
    const openEditor = () => requestOpenEditor(card.root, context);
    if (!source.trim()) {
      card.showEmpty({
        icon: "type-hierarchy",
        title: "Empty Mermaid diagram",
        description: "Add Mermaid source to draw a diagram.",
        action: { label: "Open editor", onClick: openEditor },
      });
      return card.root;
    }
    let destroyed = false;
    const onSchemeChange = () => load();
    card.onDestroy(() => {
      destroyed = true;
      window.removeEventListener(MERMAID_SCHEME_EVENT, onSchemeChange);
    });
    window.addEventListener(MERMAID_SCHEME_EVENT, onSchemeChange);
    const load = () => {
      card.showLoading("Rendering diagram\u2026");
      const scope = card.root.isConnected
        ? card.root
        : document.querySelector("[data-flow-content]");
      void renderMermaidSource(source, scope).then((result) => {
        if (destroyed) return;
        if (result.kind !== "svg") {
          svg = null;
          card.showError({
            ...(result.kind === "error"
              ? errorOptions(result.error)
              : errorOptions({
                  summary: "The render was cancelled",
                  line: null,
                  detail: "",
                })),
            onRetry: load,
            retryLabel: "Try again",
            actions: [
              {
                label: "Open source",
                onClick: openEditor,
                variant: "secondary",
              },
            ],
          });
          card.refresh();
          return;
        }
        svg = result.svg;
        const holder = document.createElement("div");
        holder.className = "mermaid-render-block";
        mountMermaidSvg(holder, result);
        card.showPreview(holder);
        card.refresh();
      });
    };
    load();
    return card.root;
  },

  disposePreview: disposeEmbedCards,

  openEditor(_content: unknown, _requestId: string, filePath?: string | null) {
    if (filePath)
      postTypedMessage(MessageType.OPEN_FILE_LINK, { path: filePath });
  },

  onSaved: MessageType.EDIT_MERMAID_SOURCE,

  extractSavedContent(msg: Record<string, unknown>): string {
    return typeof msg.code === "string" ? msg.code : "";
  },

  serializeContent(data: unknown): string {
    return typeof data === "string" ? data : "";
  },

  defaultFilename(docName: string, index: number): string {
    return `${docName}-diagram-${index}.mmd`;
  },

  stub: "",
};

registerRenderer(mermaidRenderer);
