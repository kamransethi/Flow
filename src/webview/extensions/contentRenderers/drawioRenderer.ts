// src/webview/extensions/contentRenderers/drawioRenderer.ts
//
// Linked-content renderer for Draw.io `.drawio.svg` files and legacy inline
// `drawio` fences. The SVG is already an image; double-click opens the
// Draw.io Integration extension through OPEN_DRAWIO_FILE.
import { MessageType, postTypedMessage } from "../../../shared/messageTypes";
import { disposeEmbedCards } from "../../core/uiDomEmbedCard";
import { registerRenderer } from "./index";
import { createRendererCard, openEditorLabel } from "./rendererCard";
import type { ContentRenderer } from "./types";

const DRAWIO_STUB =
  '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600"><mxfile host="app.diagrams.net" type="device"><diagram id="page-1" name="Page 1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel></diagram></mxfile></svg>';

export const drawioRenderer: ContentRenderer = {
  format: "drawio",
  fileExtension: ".drawio.svg",
  label: "Draw.io",

  parseContent(raw: string): unknown {
    return raw;
  },

  renderPreview(content, filePath, context): HTMLElement {
    const card = createRendererCard({
      type: "drawio",
      label: "Draw.io",
      openEditorLabel: openEditorLabel("Draw.io"),
      context,
    });
    const source = typeof content === "string" ? content : "";
    const openEditor = () => {
      if (context?.openEditor) context.openEditor();
      else if (filePath) {
        postTypedMessage(MessageType.OPEN_DRAWIO_FILE, { path: filePath });
      }
    };
    if (!source.trim()) {
      card.showEmpty({
        icon: "browser",
        title: "Empty Draw.io diagram",
        description: "Open the Draw.io editor to start drawing.",
        action: { label: "Open Draw.io", onClick: openEditor },
      });
      return card.root;
    }
    const image = document.createElement("img");
    image.className = "drawio-renderer-preview";
    image.alt = "Draw.io diagram";
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
    card.showPreview(image);
    return card.root;
  },

  disposePreview: disposeEmbedCards,

  openEditor(_content, _requestId, filePath) {
    if (filePath) {
      postTypedMessage(MessageType.OPEN_DRAWIO_FILE, { path: filePath });
    }
  },

  onSaved: MessageType.LINKED_FILE_CHANGED,

  extractSavedContent(): string {
    return "";
  },

  serializeContent(data: unknown): string {
    return typeof data === "string" ? data : "";
  },

  defaultFilename(docName: string, index: number): string {
    return `${docName}-drawio-${index + 1}.drawio.svg`;
  },

  stub: DRAWIO_STUB,
};

registerRenderer(drawioRenderer);
