// src/webview/extensions/contentRenderers/bpmnRenderer.ts
import { MessageType } from "../../../shared/messageTypes";
import { emitExtensionEvent } from "../../core/extensionEventBus";
import {
  BPMN_STUB,
  stripFlowPreview,
  extractFlowPreview,
  appendFlowPreview,
} from "../bpmn";
import { disposeEmbedCards } from "../../core/uiDomEmbedCard";
import { registerRenderer } from "./index";
import {
  copySvgAction,
  createRendererCard,
  openEditorLabel,
  saveSvgAction,
  requestOpenEditor,
} from "./rendererCard";
import type { ContentRenderer, ExternalRenderContext } from "./types";

function malformedBpmn(xml: string): string | null {
  try {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    const problem = doc.querySelector("parsererror");
    return problem
      ? problem.textContent?.trim() || "The stored XML is not well-formed."
      : null;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

const bpmnRenderer: ContentRenderer = {
  format: "bpmn",
  fileExtension: ".bpmn",
  label: "BPMN process",

  derivedPreview: {
    generatedMessageType: MessageType.MODELER_PREVIEW_GENERATED,
    requestEvent: "linkedContent:generateBpmnPreview",
    buildRequest(content, requestId) {
      return { format: "bpmn", content, requestId };
    },
    hasEmbeddedAsset(content) {
      return extractFlowPreview(content) !== null;
    },
    extractAsset(msg) {
      const svg = typeof msg.svg === "string" ? msg.svg : "";
      return svg || null;
    },
    applyAsset(content, asset) {
      return appendFlowPreview(content, asset);
    },
  },

  parseContent(raw: string): unknown {
    // Return the full raw string so renderPreview can call extractFlowPreview
    // to get the cached SVG preview. openEditor strips the comment itself via
    // stripFlowPreview; serializeContent preserves it when saving to markdown.
    return raw || null;
  },

  renderPreview(
    content: unknown,
    filePath?: string | null,
    context?: ExternalRenderContext,
  ): HTMLElement {
    const raw = typeof content === "string" ? content : "";
    const svgPreview = extractFlowPreview(raw);
    const xml = stripFlowPreview(raw);

    const card = createRendererCard({
      type: "bpmn",
      label: "BPMN process",
      openEditorLabel: openEditorLabel("BPMN editor"),
      context,
      viewer: {
        kind: "bpmn",
        index: context?.diagramIndex ?? 1,
        filePath,
        editorLabel: openEditorLabel("BPMN editor"),
        getSvg: () => svgPreview,
      },
      copy: {
        label: "Copy BPMN XML",
        getText: () => (xml.trim() ? xml : null),
        disabledReason: "The process is empty",
      },
      exportActions: () => [
        copySvgAction(svgPreview),
        saveSvgAction(svgPreview, filePath, context, "process"),
      ],
    });
    const openEditor = () => requestOpenEditor(card.root, context);

    const xmlProblem = xml.trim() ? malformedBpmn(xml) : null;
    if (svgPreview) {
      const wrapper = document.createElement("div");
      wrapper.className = "bpmn-block-svg-preview";
      wrapper.innerHTML = svgPreview;
      card.showPreview(wrapper);
    } else if (!xml.trim()) {
      card.showEmpty({
        icon: "type-hierarchy",
        title: "Empty BPMN process",
        description: "Open the editor to model the process.",
        action: { label: "Open editor", onClick: openEditor },
      });
    } else if (xmlProblem) {
      card.showError({
        message: "This BPMN process could not be read",
        reason: xmlProblem,
        hint: "Fix the XML in the Markdown source, or open the editor to start again.",
        actions: [
          { label: "Open editor", onClick: openEditor, variant: "secondary" },
        ],
      });
    } else {
      card.showEmpty({
        icon: "preview",
        title: "No preview yet",
        description: "The preview appears after the process is saved.",
        action: { label: "Open editor", onClick: openEditor },
      });
    }
    return card.root;
  },

  disposePreview: disposeEmbedCards,

  openEditor(
    content: unknown,
    requestId: string,
    _filePath?: string | null,
    origin?,
  ): void {
    const raw = typeof content === "string" ? content : "";
    const xml = stripFlowPreview(raw) || BPMN_STUB;
    emitExtensionEvent("diagram:open-bpmn", {
      format: "bpmn",
      requestId,
      content: xml,
      ...(origin ? { origin } : {}),
    });
  },

  onSaved: MessageType.MODELER_SAVED,

  extractSavedContent(msg: Record<string, unknown>): string {
    const newXml = typeof msg.content === "string" ? msg.content : "";
    const newSvg = typeof msg.svg === "string" ? msg.svg : null;
    return newSvg ? appendFlowPreview(newXml, newSvg) : newXml;
  },

  serializeContent(data: unknown): string {
    return typeof data === "string" ? data : "";
  },

  defaultFilename(docName: string, index: number): string {
    return `${docName}-diagram-${index}.bpmn`;
  },

  stub: BPMN_STUB,
};

registerRenderer(bpmnRenderer);
