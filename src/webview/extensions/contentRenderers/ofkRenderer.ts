// src/webview/extensions/contentRenderers/ofkRenderer.ts
// Linked `.ofk` files in a note (spec 168 US4): `[name](diagram.ofk)` shows the
// host-rendered SVG through the same OFK_RENDER client as the ```ofk fence.
// The fence itself belongs to the `ofk` TipTap node (fenceOwnedElsewhere).
import { MessageType } from "../../../shared/messageTypes";
import { emitExtensionEvent } from "../../core/extensionEventBus";
import { disposeEmbedCards } from "../../core/uiDomEmbedCard";
import { requestOfkRender } from "../ofkRenderClient";
import { mountOfkSvg } from "../ofkSvg";
import { getFlowTheme } from "../../shared/flowTheme";
import { registerRenderer } from "./index";
import {
  copySvgAction,
  createRendererCard,
  openEditorLabel,
  requestOpenEditor,
  saveSvgAction,
} from "./rendererCard";
import type { ContentRenderer, ExternalRenderContext } from "./types";

export const ofkRenderer: ContentRenderer = {
  format: "ofk",
  fileExtension: ".ofk",
  label: "OpenFlowKit diagram",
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
      type: "ofk",
      label: "OpenFlowKit diagram",
      openEditorLabel: openEditorLabel("OpenFlowKit editor"),
      context,
      viewer: {
        kind: "ofk",
        index: context?.diagramIndex ?? 1,
        filePath,
        editorLabel: openEditorLabel("OpenFlowKit editor"),
        getSvg: () => svg,
      },
      copy: {
        label: "Copy OpenFlowKit source",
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
        title: "Empty OpenFlowKit diagram",
        description: "Add OpenFlowKit source to draw a diagram.",
        action: { label: "Open editor", onClick: openEditor },
      });
      return card.root;
    }
    let destroyed = false;
    card.onDestroy(() => {
      destroyed = true;
    });
    const load = () => {
      card.showLoading("Rendering diagram…");
      const scope = card.root.isConnected
        ? card.root
        : document.querySelector("[data-flow-content]");
      void requestOfkRender(source, null, getFlowTheme(scope)).then(
        (result) => {
          if (destroyed) return;
          if (!result.svg) {
            svg = null;
            card.showError({
              message: "Could not draw the diagram",
              reason: result.unavailable ?? "Nothing to draw",
              onRetry: load,
              actions: [
                { label: "Retry", onClick: load, variant: "secondary" },
                { label: "Open editor", onClick: openEditor, variant: "ghost" },
              ],
            });
            card.refresh();
            return;
          }
          svg = result.svg;
          const holder = document.createElement("div");
          holder.className = "ofk-linked-preview";
          mountOfkSvg(holder, result.svg);
          card.showPreview(holder);
          card.refresh();
        },
      );
    };
    load();
    return card.root;
  },

  disposePreview: disposeEmbedCards,

  openEditor(content: unknown): void {
    emitExtensionEvent("ofk:edit-source", {
      code: typeof content === "string" ? content : "",
    });
  },

  onSaved: MessageType.OFK_DOCUMENT_UPDATE,

  extractSavedContent(msg: Record<string, unknown>): string {
    return typeof msg.text === "string" ? msg.text : "";
  },

  serializeContent(data: unknown): string {
    return typeof data === "string" ? data : "";
  },

  defaultFilename(docName: string, index: number): string {
    return `${docName}-diagram-${index}.ofk`;
  },

  stub: "",
};

registerRenderer(ofkRenderer);
