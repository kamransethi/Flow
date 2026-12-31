// src/webview/extensions/contentRenderers/excalidrawRenderer.ts
//
// ContentRenderer for ```drawing fenced blocks (Excalidraw).
//
// Storage format: JSON produced by Excalidraw's serializeAsJSON().
//   - elements[]      — the shape data
//   - __svgPreview    — optional persisted full-fidelity SVG string
//
// The open-editor round-trip:
//   webview → host: OPEN_EXCALIDRAW_EDITOR { requestId, snapshot }
//   host → webview: EXCALIDRAW_SAVED        { requestId, snapshot, svg? }

import { MessageType } from "../../../shared/messageTypes";
import { withExcalidrawSvgPreview } from "../../../shared/excalidrawSnapshot";
import { emitExtensionEvent } from "../../core/extensionEventBus";
import { disposeEmbedCards } from "../../core/uiDomEmbedCard";
import { attachWidthResize, columnMaxWidth } from "../../utils/widthResize";
import { registerRenderer } from "./index";
import {
  copySvgAction,
  createRendererCard,
  openEditorLabel,
  saveSvgAction,
  requestOpenEditor,
} from "./rendererCard";
import type { ContentRenderer, ExternalRenderContext } from "./types";

// ── Preview helpers ───────────────────────────────────────────────────────────
// The preview is the persisted __svgPreview (full-fidelity, written by the
// drawing editor or the host's preview generator); there is no in-webview
// rasteriser.

interface DrawingData {
  elements?: unknown;
  files?: unknown;
  __svgPreview?: unknown;
}

/** Parsed drawing JSON, or null when the stored text is not valid JSON. */
function readDrawing(raw: string): DrawingData | null {
  try {
    const data = JSON.parse(raw) as unknown;
    return data && typeof data === "object" ? (data as DrawingData) : null;
  } catch {
    return null;
  }
}

/**
 * The drawing in Excalidraw's own clipboard format, so Copy pastes straight
 * into an Excalidraw canvas. The cached preview SVG is not part of it.
 */
function toExcalidrawClipboard(data: DrawingData): string {
  return JSON.stringify({
    type: "excalidraw/clipboard",
    elements: Array.isArray(data.elements) ? data.elements : [],
    files: data.files && typeof data.files === "object" ? data.files : {},
  });
}

function buildSvgPreview(
  svg: string,
  onDestroy: (fn: () => void) => void,
): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.className = "drawing-block-svg-preview";
  // Respect the SVG's natural width so small drawings aren't magnified
  try {
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    const naturalWidth = parseFloat(
      doc.documentElement.getAttribute("width") ?? "0",
    );
    if (naturalWidth > 0) wrapper.style.maxWidth = `${naturalWidth}px`;
  } catch {
    // ignore parse errors — just render without width constraint
  }
  // No height cap and no scrollbar: the SVG keeps its aspect ratio, so a tall
  // drawing is shown in full and the user narrows it with the handle.
  wrapper.innerHTML = svg;
  // Session-only resize: only the width changes (display size only; export
  // reads the viewBox, not this width). The upper bound is the editor column,
  // not the parent: the drawing block hugs its content, so a parent-based
  // bound would shrink together with the drawing and it could never grow back.
  const { dispose } = attachWidthResize({
    target: wrapper,
    label: "Resize drawing",
    getMaxWidth: () => columnMaxWidth(wrapper),
    onResize: (width) => {
      wrapper.style.width = `${width}px`;
      wrapper.style.maxWidth = `${width}px`;
    },
  });
  onDestroy(dispose);
  return wrapper;
}

// ── Stub ──────────────────────────────────────────────────────────────────────

// Literal on purpose: viewBackgroundColor is Excalidraw file data.
const EXCALIDRAW_STUB = JSON.stringify({
  type: "excalidraw",
  version: 2,
  source: "flux-flow",
  elements: [],
  appState: { gridSize: null, viewBackgroundColor: "#ffffff" },
  files: {},
});

// ── Renderer implementation ───────────────────────────────────────────────────

const excalidrawRenderer: ContentRenderer = {
  format: "drawing",

  fileExtension: ".excalidraw",

  label: "Drawing",

  derivedPreview: {
    generatedMessageType: MessageType.EXCALIDRAW_PREVIEW_GENERATED,
    requestEvent: "linkedContent:generateExcalidrawPreview",
    buildRequest(content, requestId) {
      return { json: content, requestId };
    },
    hasEmbeddedAsset(content) {
      // A malformed snapshot can't be regenerated either, so treat it the
      // same as "already has an asset" — skip the request either way.
      try {
        const parsed = JSON.parse(content) as { __svgPreview?: unknown };
        return Boolean(parsed.__svgPreview);
      } catch {
        return true;
      }
    },
    extractAsset(msg) {
      const svg = typeof msg.svg === "string" ? msg.svg : "";
      return svg || null;
    },
    applyAsset(content, asset) {
      try {
        const data = JSON.parse(content) as Record<string, unknown>;
        data.__svgPreview = asset;
        return JSON.stringify(data);
      } catch {
        return content;
      }
    },
  },

  parseContent(raw: string): unknown {
    if (!raw.trim()) return {};
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      // Return raw string so downstream can still round-trip it
      return raw;
    }
  },

  renderPreview(
    content: unknown,
    filePath?: string | null,
    context?: ExternalRenderContext,
  ): HTMLElement {
    const raw = typeof content === "string" ? content : JSON.stringify(content);
    const data = readDrawing(raw);
    const svg =
      data && typeof data.__svgPreview === "string" && data.__svgPreview
        ? data.__svgPreview
        : null;

    const card = createRendererCard({
      type: "drawing",
      label: "Drawing",
      openEditorLabel: openEditorLabel("drawing editor"),
      context,
      copy: {
        label: "Copy drawing",
        getText: () => (data ? toExcalidrawClipboard(data) : null),
        disabledReason: "The drawing data could not be read",
      },
      exportActions: () => [
        copySvgAction(svg),
        saveSvgAction(svg, filePath, context, "drawing"),
      ],
    });
    const openEditor = () => requestOpenEditor(card.root, context);

    if (!data) {
      card.showError({
        message: "This drawing could not be read",
        reason: "The stored drawing is not valid Excalidraw JSON.",
        hint: "Fix the JSON in the Markdown source, or open the editor to start again.",
        actions: [
          { label: "Open editor", onClick: openEditor, variant: "secondary" },
        ],
      });
    } else if (svg) {
      card.showPreview(buildSvgPreview(svg, card.onDestroy));
    } else if (!Array.isArray(data.elements) || data.elements.length === 0) {
      card.showEmpty({
        icon: "edit",
        title: "Empty drawing",
        description: "Open the editor to start drawing.",
        action: { label: "Open editor", onClick: openEditor },
      });
    } else {
      card.showEmpty({
        icon: "preview",
        title: "No preview yet",
        description: "The preview appears after the drawing is saved.",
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
    const snapshot =
      typeof content === "string" ? content : JSON.stringify(content);
    emitExtensionEvent("diagram:open-excalidraw", {
      requestId,
      snapshot,
      ...(origin ? { origin } : {}),
    });
  },

  onSaved: MessageType.EXCALIDRAW_SAVED,

  extractSavedContent(msg: Record<string, unknown>): string {
    // The host sends { requestId, snapshot, svg? }.
    // snapshot is the serialized Excalidraw JSON; svg is an optional preview.
    // If svg is present we stitch it into the JSON under __svgPreview so that
    // the next renderPreview call can use the full-fidelity render without
    // re-running the lightweight SVG generator.
    const snapshot = typeof msg.snapshot === "string" ? msg.snapshot : "";
    const svg = typeof msg.svg === "string" ? msg.svg : undefined;
    return withExcalidrawSvgPreview(snapshot, svg);
  },

  serializeContent(data: unknown): string {
    return typeof data === "string" ? data : JSON.stringify(data);
  },

  defaultFilename(docName: string, index: number): string {
    return `${docName}-drawing-${index}.excalidraw`;
  },

  stub: EXCALIDRAW_STUB,
};

registerRenderer(excalidrawRenderer);

export { excalidrawRenderer };
