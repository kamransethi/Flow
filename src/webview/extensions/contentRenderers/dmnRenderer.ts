// src/webview/extensions/contentRenderers/dmnRenderer.ts
import { MessageType } from "../../../shared/messageTypes";
import { emitExtensionEvent } from "../../core/extensionEventBus";
import {
  stripFlowPreview,
  extractFlowPreview,
  appendFlowPreview,
} from "../bpmn";
import { DMN_STUB } from "../dmn";
import { sanitizeOfkSvg } from "../ofkSvg";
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

function malformedDmn(xml: string): string | null {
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

const dmnRenderer: ContentRenderer = {
  format: "dmn",
  fileExtension: ".dmn",
  label: "DMN decision",

  derivedPreview: {
    generatedMessageType: MessageType.MODELER_PREVIEW_GENERATED,
    requestEvent: "linkedContent:generateDmnPreview",
    buildRequest(content, requestId) {
      return { format: "dmn", content, requestId };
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
    // to get the cached DRD SVG preview. openEditor strips the comment itself;
    // serializeContent preserves it when saving to markdown.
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
    const svgNode = svgPreview ? sanitizeOfkSvg(svgPreview) : null;
    const safeSvg = svgNode ? svgNode.outerHTML : null;

    const card = createRendererCard({
      type: "dmn",
      label: "DMN decision",
      openEditorLabel: openEditorLabel("DMN editor"),
      context,
      viewer: {
        kind: "dmn",
        index: context?.diagramIndex ?? 1,
        filePath,
        editorLabel: openEditorLabel("DMN editor"),
        getSvg: () => safeSvg,
      },
      copy: {
        label: "Copy DMN XML",
        getText: () => (xml.trim() ? xml : null),
        disabledReason: "The decision model is empty",
      },
      exportActions: () => [
        copySvgAction(safeSvg),
        saveSvgAction(safeSvg, filePath, context, "decision"),
      ],
    });
    const openEditor = () => requestOpenEditor(card.root, context);

    const xmlProblem = xml.trim() ? malformedDmn(xml) : null;
    if (svgPreview && !svgNode) {
      card.showError({
        message: "This DMN preview could not be read",
        reason: "The cached SVG preview is invalid.",
        hint: "Open the editor to refresh the preview.",
        actions: [
          { label: "Open editor", onClick: openEditor, variant: "secondary" },
        ],
      });
    } else if (svgNode) {
      const wrapper = document.createElement("div");
      wrapper.className = "dmn-block-svg-preview";
      wrapper.appendChild(svgNode);
      card.showPreview(wrapper);
    } else if (!xml.trim()) {
      card.showEmpty({
        icon: "type-hierarchy",
        title: "Empty DMN decision",
        description: "Open the editor to model the decision.",
        action: { label: "Open editor", onClick: openEditor },
      });
    } else if (xmlProblem) {
      card.showError({
        message: "This DMN decision could not be read",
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
        description: "The preview appears after the decision is saved.",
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
    const xml = stripFlowPreview(raw) || DMN_STUB;
    emitExtensionEvent("diagram:open-dmn", {
      format: "dmn",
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
    return `${docName}-decision-${index}.dmn`;
  },

  stub: DMN_STUB,
};

registerRenderer(dmnRenderer);
