// src/webview/extensions/contentRenderers/documentRenderer.ts
//
// Linked-content renderers for Flow's document and slide viewers: Word and
// PowerPoint (.docx/.pptx), PDF (.pdf), HTML outlines (.html/.htm) and the
// OpenFlowKit canvas document (.openflow.json). Each is image-syntax
// previewable: a standalone `![name](media/file.pdf)` becomes a linked-content
// block and opens the real Flow viewer in a tab. Inline previews are view-only
// and share the same card shell as every other embed.
import { MessageType, postTypedMessage } from "../../../shared/messageTypes";
import { disposeEmbedCards } from "../../core/uiDomEmbedCard";
import { registerRenderer } from "./index";
import { createRendererCard, openEditorLabel } from "./rendererCard";
import type { ContentRenderer } from "./types";

export interface DocumentRendererSpec {
  format: string;
  fileExtension: string;
  fileExtensions?: readonly string[];
  label: string;
  /** What the inline card tells the reader before they open the viewer. */
  previewHint: string;
  editorName: string;
  icon: string;
}

function createDocumentRenderer(spec: DocumentRendererSpec): ContentRenderer {
  return {
    format: spec.format,
    fileExtension: spec.fileExtension,
    ...(spec.fileExtensions ? { fileExtensions: spec.fileExtensions } : {}),
    label: spec.label,
    requiresExternal: true,
    previewOnly: true,

    parseContent(raw: string): unknown {
      return raw;
    },

    renderPreview(content, _filePath, context): HTMLElement {
      const card = createRendererCard({
        type: "document",
        label: spec.label,
        openEditorLabel: openEditorLabel(spec.editorName),
        context,
      });
      const openEditor = () => {
        if (context?.openEditor) context.openEditor();
      };
      const source = typeof content === "string" ? content : "";
      if (spec.format === "html" && source.trim()) {
        // View-only rendering of the page in an opaque-origin sandbox: no
        // scripts, forms or navigation can reach the editor webview.
        const holder = document.createElement("div");
        holder.className = "html-renderer-preview";
        const frame = document.createElement("iframe");
        frame.className = "html-renderer-frame";
        frame.setAttribute("sandbox", "");
        frame.setAttribute("title", `${spec.label} preview`);
        frame.srcdoc = source;
        holder.appendChild(frame);
        card.showPreview(holder);
        return card.root;
      }
      card.showEmpty({
        icon: spec.icon,
        title: spec.label,
        description: spec.previewHint,
        action: { label: spec.editorName, onClick: openEditor },
      });
      return card.root;
    },

    disposePreview: disposeEmbedCards,

    openEditor(_content, _requestId, filePath) {
      if (filePath) {
        postTypedMessage(MessageType.OPEN_FILE_LINK, { path: filePath });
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
      return `${docName}-${spec.format}-${index}${spec.fileExtension}`;
    },

    stub: "",
  };
}

export const officeRenderer = createDocumentRenderer({
  format: "office",
  fileExtension: ".docx",
  fileExtensions: [".pptx"],
  label: "Word and PowerPoint documents",
  previewHint: "Opens in the Flow Office viewer.",
  editorName: "Flow Office",
  icon: "file",
});

export const pdfRenderer = createDocumentRenderer({
  format: "pdf",
  fileExtension: ".pdf",
  label: "PDF document",
  previewHint: "Opens in the Flow PDF viewer.",
  editorName: "PDF viewer",
  icon: "file-pdf",
});

export const htmlRenderer = createDocumentRenderer({
  format: "html",
  fileExtension: ".html",
  fileExtensions: [".htm"],
  label: "HTML outline",
  previewHint: "Opens in Flow Outline.",
  editorName: "Flow Outline",
  icon: "code",
});

export const openflowRenderer = createDocumentRenderer({
  format: "openflow",
  fileExtension: ".openflow.json",
  label: "OpenFlowKit canvas",
  previewHint: "Opens on the OpenFlowKit canvas.",
  editorName: "OpenFlowKit canvas",
  icon: "type-hierarchy",
});

registerRenderer(officeRenderer);
registerRenderer(pdfRenderer);
registerRenderer(htmlRenderer);
registerRenderer(openflowRenderer);
