/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * @file exportContent.ts - Extract and prepare content for export
 * @description Collects HTML content from the editor and converts Mermaid SVGs
 * to PNG images for high-quality export to PDF/Word.
 */

import { Editor } from "@tiptap/core";
import {
  getMermaidPositions,
  getOfkBlocks,
  serializeDocToHtml,
} from "./docSerializer";
import { normalizeLocalReference } from "../../shared/localReference";
import { parseFrontmatter } from "../../shared/frontmatterUtils";
import { nextDiagramId } from "../../shared/diagramIds";
import {
  isDiagramNodeType,
  isExternalPreviewDiagramFormat,
  isInlineLinkedDiagramFormat,
  previewSvgSelectorFor,
} from "../../shared/diagramFences";
import { renderMermaidForExport } from "../shared/mermaidExportRenderer";
import { renderOfkForExport } from "../shared/ofkExportRenderer";
import { waitForExternalPreview } from "./externalPreviewReadiness";

/**
 * Export content data structure
 */
export interface ExportContent {
  html: string;
  mermaidImages: Array<{
    id: string;
    pngDataUrl: string;
    originalSvg: string;
    width?: number; // Rendered width in pixels
    height?: number; // Rendered height in pixels
  }>;
}

/**
 * Collect HTML content and Mermaid diagrams from the editor
 *
 * @param editor - TipTap editor instance
 * @returns Export-ready content with HTML and Mermaid PNGs
 */
export async function collectExportContent(
  editor: Editor,
): Promise<ExportContent> {
  const mermaidImages: ExportContent["mermaidImages"] = [];

  // FR-003: use AST serialization — no cloneNode, no CSS-class queries.
  // serializeDocToHtml walks doc.descendants() and:
  //   - emits <img data-mermaid-id="N"> placeholders for mermaid nodes
  //   - reads node.attrs.rawHtml for raw-HTML inline/block nodes
  //   - normalises image src from data-markdown-src attrs
  const {
    html: serializedHtml,
    mermaidIds,
    ofkIds,
  } = serializeDocToHtml(editor);

  // Convert mermaid diagrams to PNG.
  // Use getMermaidPositions() + editor.view.nodeDOM(pos) to locate the live
  // rendered SVG by document position — avoids CSS class coupling.
  const mermaidPositions = getMermaidPositions(editor);
  for (let i = 0; i < mermaidIds.length; i++) {
    const id = mermaidIds[i];
    const pos = mermaidPositions[i];

    if (pos === undefined) continue;

    const domNode = editor.view.nodeDOM(pos);
    const renderBlock =
      domNode instanceof HTMLElement
        ? (domNode.querySelector(".mermaid-render-block") as HTMLElement | null)
        : null;

    if (!renderBlock) continue;

    const svgElement = renderBlock.querySelector(
      "svg",
    ) as unknown as SVGSVGElement | null;
    if (!svgElement) continue;

    try {
      const renderBlockRect = renderBlock.getBoundingClientRect();
      const renderedWidth =
        renderBlockRect.width > 0
          ? Math.round(renderBlockRect.width)
          : undefined;
      const renderedHeight =
        renderBlockRect.height > 0
          ? Math.round(renderBlockRect.height)
          : undefined;

      // Export is always light: re-render the source with the built-in
      // `default` theme instead of rasterising the (possibly dark) on-screen SVG.
      const exportSvg = await lightMermaidSvg(
        editor.state.doc.nodeAt(pos)?.textContent ?? "",
      );
      const pngDataUrl = await svgToPng(exportSvg ?? svgElement);

      mermaidImages.push({
        id,
        pngDataUrl,
        originalSvg: (exportSvg ?? svgElement).outerHTML,
        width: renderedWidth,
        height: renderedHeight,
      });
    } catch (error) {
      console.error("[Flow] Failed to convert Mermaid SVG to PNG:", error);
    }
  }

  // Replace <img data-mermaid-id="N"> placeholders with PNG data URLs
  let finalHtml = serializedHtml;
  for (const entry of mermaidImages) {
    finalHtml = finalHtml.replace(
      new RegExp(`<img data-mermaid-id="${entry.id}"[^>]*>`, "g"),
      `<img src="${entry.pngDataUrl}" alt="Mermaid diagram" class="mermaid-export-image" data-mermaid-id="${entry.id}">`,
    );
  }

  // OpenFlowKit blocks: the host renders a light SVG per block (R6).
  const ofkBlocks = getOfkBlocks(editor);
  for (let i = 0; i < ofkIds.length; i++) {
    const png = ofkBlocks[i]
      ? await ofkLightPng(ofkBlocks[i].source, ofkBlocks[i].view)
      : "";
    if (!png) continue;
    finalHtml = finalHtml.replace(
      new RegExp(`<img data-ofk-id="${ofkIds[i]}"[^>]*>`, "g"),
      `<img src="${png}" alt="OpenFlowKit diagram" class="mermaid-export-image" data-ofk-id="${ofkIds[i]}">`,
    );
  }

  // Capture column widths from the live rendered DOM so DOCX gets the same
  // proportional layout the browser already computed.
  finalHtml = captureTableColumnWidths(editor, finalHtml);

  return {
    html: finalHtml,
    mermaidImages,
  };
}

/**
 * Read rendered column widths from the live editor DOM and inject them as
 * width="X%" attributes into the serialized HTML string.
 *
 * The browser has already laid the table out correctly; this preserves that
 * layout in the DOCX output. @turbodocx/html-to-docx reads width attributes
 * on <td>/<th> and maps them to w:tcW in OOXML.
 *
 * DOM table order matches HTML table order (both walk the same ProseMirror
 * document sequence), so positional nth-table matching is reliable.
 */
function captureTableColumnWidths(editor: Editor, html: string): string {
  const domTables = Array.from(
    editor.view.dom.querySelectorAll<HTMLTableElement>("table"),
  );
  if (domTables.length === 0) return html;

  // Capture absolute pixel widths from the live DOM.
  // @turbodocx/html-to-docx reads cell width from CSS style="width: Xpx"
  // and converts via pixelToTWIP (1px = 15 twips). Percentages would require
  // a resolved table width to work, which the library doesn't propagate correctly.
  const tableColWidths: number[][] = domTables.map((table) => {
    const firstRow = table.querySelector("tr");
    if (!firstRow) return [];
    const cells = Array.from(firstRow.querySelectorAll<HTMLElement>("th, td"));
    if (cells.length === 0) return [];
    return cells.map((cell) => Math.round(cell.getBoundingClientRect().width));
  });

  let tableIndex = 0;
  return html.replace(
    /(<table\b[^>]*>)([\s\S]*?)(<\/table>)/gi,
    (_, openTag: string, body: string, closeTag: string) => {
      const widths = tableColWidths[tableIndex++];
      if (!widths || widths.length === 0) return `${openTag}${body}${closeTag}`;

      let colIndex = 0;
      const patchedBody = body.replace(
        /<\/tr>|<(th|td)(\b[^>]*)>/gi,
        (match: string, tag?: string, attrs?: string) => {
          if (!tag) {
            colIndex = 0; // </tr> — reset per row
            return match;
          }
          const px = widths[colIndex];
          colIndex++;
          if (px === undefined) return match;

          const a = attrs ?? "";
          // Width already in inline style — leave it alone
          if (/style\s*=\s*["'][^"']*\bwidth\s*:/i.test(a)) return match;
          // Append to existing style, or add new style attribute
          if (/\bstyle\s*=/i.test(a)) {
            return `<${tag}${a.replace(/(style\s*=\s*["'])([^"']*)/, `$1$2; width: ${px}px`)}>`;
          }
          return `<${tag}${a} style="width: ${px}px">`;
        },
      );
      return `${openTag}${patchedBody}${closeTag}`;
    },
  );
}

/**
 * Convert SVG element to PNG data URL, preserving aspect ratio and sans-serif font
 *
 * @param svgElement - SVG DOM element
 * @returns PNG image as data URL
 */
async function svgToPng(svgElement: SVGSVGElement): Promise<string> {
  return new Promise((resolve, reject) => {
    try {
      // Get SVG dimensions - try viewBox first as it has correct aspect ratio
      let width = 800;
      let height = 600;

      if (svgElement.viewBox?.baseVal) {
        width = svgElement.viewBox.baseVal.width;
        height = svgElement.viewBox.baseVal.height;
      } else if (
        svgElement.width?.baseVal?.value &&
        svgElement.height?.baseVal?.value
      ) {
        width = svgElement.width.baseVal.value;
        height = svgElement.height.baseVal.value;
      } else {
        const bbox = svgElement.getBoundingClientRect();
        if (bbox.width > 0 && bbox.height > 0) {
          width = bbox.width;
          height = bbox.height;
        }
      }

      // Clone SVG and force sans-serif font to prevent inheriting serif from export document
      const svgClone = svgElement.cloneNode(true) as SVGSVGElement;
      const sansSerifFont =
        "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
      svgClone.style.fontFamily = sansSerifFont;

      // Also set font-family on any text elements to ensure they don't inherit serif
      const textElements = svgClone.querySelectorAll("text, tspan, g");
      textElements.forEach((el) => {
        (el as HTMLElement).style.fontFamily = sansSerifFont;
      });

      // Create canvas with proper dimensions (high DPI)
      const scale = 2; // 2x for high quality
      const canvas = document.createElement("canvas");
      canvas.width = width * scale;
      canvas.height = height * scale;

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Failed to get canvas context"));
        return;
      }

      // Scale context for high quality rendering
      ctx.scale(scale, scale);

      // White background for PDFs. Literal on purpose: export output is read
      // outside the webview, where no Flow token exists.
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);

      // Convert SVG to image using data URL (avoids canvas tainting from blob URLs)
      // Use the cloned SVG with sans-serif font forced
      const svgData = new XMLSerializer().serializeToString(svgClone);
      const encodedSvgData =
        "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgData);

      const img = new Image();
      img.onload = () => {
        // Draw the image at exact dimensions to preserve aspect ratio
        ctx.drawImage(img, 0, 0, width, height);

        // Convert canvas to PNG
        const pngDataUrl = canvas.toDataURL("image/png");
        resolve(pngDataUrl);
      };

      img.onerror = () => {
        reject(new Error("Failed to load SVG as image"));
      };

      img.src = encodedSvgData;
    } catch (error) {
      reject(error);
    }
  });
}

// ── New structured payload for PDF / DOCX export ───────────────────────────

export interface DocumentExportPayload {
  format: "pdf" | "docx";
  doc: Record<string, unknown>;
  assets: Array<{
    nodeId: string;
    format: string;
    pngDataUrl: string;
  }>;
  localImages: Array<{ relativeSrc: string; absolutePath: string }>;
  title: string;
  frontmatter: Record<string, unknown>;
  /** True when a non-empty frontmatter block could not be parsed (frontmatter is then {}). */
  frontmatterUnreadable?: boolean;
  sourceFilePath: string;
}

/**
 * Collect the ProseMirror JSON document plus diagram assets and local image
 * references for export. This replaces the HTML-first approach used by
 * `collectExportContent` — the extension host receives the raw PM JSON and
 * renders it server-side via `walkPmJson + createHtmlRenderer`.
 */
export async function collectDocumentPayload(
  editor: Editor,
  format: "pdf" | "docx",
  sourceFilePath: string,
  rawFrontmatter?: string | null,
): Promise<DocumentExportPayload> {
  const doc = editor.getJSON() as Record<string, unknown>;
  const localImages: DocumentExportPayload["localImages"] = [];

  // Collect diagram info synchronously during walk
  const diagramCaptures: Array<{
    nodeId: string;
    format: string;
    domNode: HTMLElement | null;
    /** Set for a linked file, which may not have loaded yet. */
    externalPath?: string;
    /** An OpenFlowKit block's source and view (rendered by the host). */
    ofk?: { source: string; view: string | null };
  }> = [];

  // Sequential per-format counters so nodes without an explicit nodeId attr
  // get a stable, deterministic ID the walker can reproduce by counting the
  // same node types in document order (position-based IDs won't match).
  const linkedContentCounts = new Map<string, number>();
  const diagramTypeCounts = new Map<string, number>();

  editor.state.doc.descendants((node, pos) => {
    if (isDiagramNodeType(node.type.name)) {
      const typeName = node.type.name;
      const explicitId = node.attrs.nodeId as string | undefined;
      let nodeId: string;
      if (explicitId) {
        nodeId = explicitId;
      } else {
        nodeId = nextDiagramId(diagramTypeCounts, typeName);
      }
      const domNode = editor.view.nodeDOM(pos) as HTMLElement | null;
      diagramCaptures.push({
        nodeId,
        format: typeName,
        domNode,
        ...(typeName === "ofk"
          ? {
              ofk: {
                source: node.textContent,
                view: (node.attrs.view as string | null) ?? null,
              },
            }
          : {}),
      });
    } else if (node.type.name === "linkedContent") {
      const format = node.attrs.format as string | undefined;
      const mode = (node.attrs.mode as string | undefined) ?? "inline";
      if (
        mode !== "external" &&
        format &&
        isInlineLinkedDiagramFormat(format) &&
        previewSvgSelectorFor(format) !== null
      ) {
        const nodeId = nextDiagramId(linkedContentCounts, format);
        const domNode = editor.view.nodeDOM(pos) as HTMLElement | null;
        diagramCaptures.push({ nodeId, format, domNode });
      } else if (
        mode === "external" &&
        format &&
        isExternalPreviewDiagramFormat(format)
      ) {
        // A linked .excalidraw / .bpmn file has no inline content; its
        // rendered preview is the only copy of the diagram the export can
        // embed. It counts on its own `<format>-external` sequence so inline
        // ids don't shift (the serializer's resolveExternalAsset mirrors it).
        const nodeId = nextDiagramId(linkedContentCounts, `${format}-external`);
        const domNode = editor.view.nodeDOM(pos) as HTMLElement | null;
        const filePath = node.attrs.filePath as string | null | undefined;
        diagramCaptures.push({
          nodeId,
          format,
          domNode,
          externalPath: filePath || undefined,
        });
      }
    }

    if (node.type.name === "image") {
      // Images loaded straight from markdown text (contentType: "markdown")
      // never get "markdown-src" populated — @tiptap/extension-image's
      // built-in parseMarkdown only sets `src` (CustomImage's markdown-src
      // attr is only backfilled by its HTML parseHTML rule, which doesn't
      // run for markdown-sourced content). Fall back to `src` so these
      // images still get resolved for export, matching the walker's own
      // `markdown-src ?? src` fallback (documentSerializer/walker.ts).
      const relativeSrc =
        (node.attrs["markdown-src"] as string | undefined) ||
        (node.attrs.src as string | undefined) ||
        "";
      if (relativeSrc && !relativeSrc.startsWith("http")) {
        const dir = sourceFilePath.replace(/[/\\][^/\\]*$/, "");
        const absolutePath = resolveAbsolutePath(dir, relativeSrc);
        if (!localImages.find((r) => r.relativeSrc === relativeSrc)) {
          localImages.push({ relativeSrc, absolutePath });
        }
      }
    }
    return true;
  });

  // Linked files load lazily on scroll: load the ones not yet shown so
  // their previews exist before capture.
  await Promise.all(
    diagramCaptures.map(({ domNode, format, externalPath }) => {
      const selector = previewSvgSelectorFor(format);
      return domNode && externalPath && selector
        ? waitForExternalPreview(domNode, externalPath, selector)
        : undefined;
    }),
  );

  // Capture diagram PNGs asynchronously
  const assets: DocumentExportPayload["assets"] = await Promise.all(
    diagramCaptures.map(async ({ nodeId, format, domNode, ofk }) => ({
      nodeId,
      format,
      pngDataUrl: ofk
        ? await ofkLightPng(ofk.source, ofk.view)
        : domNode
          ? await captureDiagramPng(
              domNode,
              format,
              format === "mermaid"
                ? mermaidSourceOf(editor, domNode)
                : undefined,
            )
          : "",
    })),
  );
  // Use caller-supplied raw YAML (state.currentFrontmatter) when available —
  // that is the authoritative source used by save, properties panel, and the
  // entire editor. Fall back to PM node extraction only as a last resort.
  const rawText = rawFrontmatter ?? "";
  const frontmatter = rawText ? parseFrontmatter(`---\n${rawText}\n---\n`) : {};
  const frontmatterUnreadable =
    rawText.trim() !== "" && Object.keys(frontmatter).length === 0;

  const title = getDocumentTitle(editor);

  return {
    format,
    doc,
    assets,
    localImages,
    title,
    frontmatter,
    frontmatterUnreadable,
    sourceFilePath,
  };
}

/** A light-theme PNG of an OFK block from the host's SVG; "" when none. */
async function ofkLightPng(
  source: string,
  view: string | null,
): Promise<string> {
  try {
    const result = await renderOfkForExport(source, view);
    if (!result?.svg) return "";
    const root = new DOMParser().parseFromString(
      result.svg,
      "image/svg+xml",
    ).documentElement;
    return root instanceof SVGSVGElement ? await svgToPng(root) : "";
  } catch {
    return "";
  }
}

/** Source text of the mermaid node rendered into `domNode`. */
function mermaidSourceOf(editor: Editor, domNode: HTMLElement): string {
  let source = "";
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "mermaid" && editor.view.nodeDOM(pos) === domNode) {
      source = node.textContent;
      return false;
    }
    return source === "";
  });
  return source;
}

/**
 * Render mermaid source with the light built-in theme and parse it into a
 * detached SVG element; null when it does not render (callers fall back to
 * the on-screen SVG).
 */
async function lightMermaidSvg(source: string): Promise<SVGSVGElement | null> {
  const markup = await renderMermaidForExport(source);
  if (!markup) return null;
  const parsed = new DOMParser().parseFromString(markup, "image/svg+xml");
  const root = parsed.documentElement;
  return root instanceof SVGSVGElement ? root : null;
}

async function captureDiagramPng(
  domNode: HTMLElement,
  type: string,
  mermaidSource?: string,
): Promise<string> {
  try {
    if (type === "mermaid" && mermaidSource) {
      const light = await lightMermaidSvg(mermaidSource);
      if (light) return await svgToPng(light);
    }
    // Scope the SVG/canvas lookup to the preview container so we don't
    // accidentally capture decorative header icons (e.g. the placeholder SVG
    // rendered inside .drawing-block-icon for linkedContent/excalidraw nodes).
    const previewContainer = domNode.querySelector(
      ".drawing-block-preview",
    ) as HTMLElement | null;
    const scope: Element = previewContainer ?? domNode;

    // Prefer the drawing's own SVG: an unrendered card (no preview, error)
    // carries a decorative state icon that must not be exported as the drawing.
    const ownSelector = previewSvgSelectorFor(type);
    const ownSvg = ownSelector ? scope.querySelector(ownSelector) : null;
    if (ownSelector && !ownSvg) return "";
    const svg = ownSvg ?? scope.querySelector("svg");
    if (svg) {
      return await svgToPng(svg as SVGSVGElement);
    }
    const previewImage = scope.querySelector(
      "img.cli-diagram-svg",
    ) as HTMLImageElement | null;
    if (previewImage && previewImage.src) {
      const image = new Image();
      image.src = previewImage.src;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth || 800;
      canvas.height = image.naturalHeight || 600;
      const context = canvas.getContext("2d");
      if (context) {
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL("image/png");
      }
    }
    const canvas = scope.querySelector("canvas");
    if (canvas) return (canvas as HTMLCanvasElement).toDataURL("image/png");
  } catch {
    // capture failed — caller receives empty string
  }
  return "";
}

function resolveAbsolutePath(dir: string, relativeSrc: string): string {
  const isAbsolute = dir.startsWith("/");
  // URL-decode and drop ?query/#fragment exactly like the host path guard
  // (shared normalizeLocalReference); the host guard stays authoritative.
  const cleaned = normalizeLocalReference(relativeSrc) ?? relativeSrc;
  const parts = [...dir.split("/"), ...cleaned.split("/")];
  const resolved: string[] = [];
  for (const part of parts) {
    if (part === "..") resolved.pop();
    else if (part && part !== ".") resolved.push(part);
  }
  // Re-add the leading slash for Unix absolute paths (split strips it).
  return (isAbsolute ? "/" : "") + resolved.join("/");
}

// ── Existing helpers (keep for callers that still use the HTML-first path) ──

/**
 * Get document title from editor content
 * Looks for first H1 heading, falls back to filename
 *
 * @param editor - TipTap editor instance
 * @returns Document title
 */
export function getDocumentTitle(editor: Editor): string {
  let title = "";
  editor.state.doc.descendants((node) => {
    if (node.type.name === "heading" && node.attrs.level === 1 && !title) {
      title = node.textContent;
      return false;
    }
    return true;
  });
  return title.trim() || "Untitled Document";
}
