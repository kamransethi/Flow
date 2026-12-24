import type {
  NodeVisitor,
  DiagramAsset,
  LocalImageRef,
  TableRowData,
  ProseMirrorJSON,
} from "../types";
import { EXTENSION_SERIALIZERS } from "../extensions/registry";
import { applyMarksHtml, escapeHtml } from "./markUtils";
import { renderHtmlDiagram, renderHtmlTable } from "./htmlPrimitives";
import { logWarn } from "../../../core/logger";

// ── Word/PDF page-width image clamping ──────────────────────────────
//
// Word export (@turbodocx/html-to-docx) converts an <img width/height>
// attribute directly into a fixed-size image in the DOCX XML — unlike a
// browser, it does NOT honor the `img { max-width: 100% }` CSS rule from
// exportStyles.ts. An image resized larger than the page's printable area
// (e.g. a 900px-wide screenshot) therefore overflowed the page in the
// exported Word document instead of shrinking to fit, even though the same
// HTML renders fine in the PDF path (a real browser, which does apply the
// CSS). Clamping the emitted width/height here (preserving aspect ratio)
// fixes Word without changing anything visible in the PDF/preview path.
//
// Page content width derives from getDocxDocumentOptions() in
// exportStyles.ts: default US Letter page (12240 twips / 8.5in) minus the
// 0.75in margins on each side = 7.0in of printable width, at the standard
// 96 CSS-px-per-inch used by @turbodocx/html-to-docx's own EMU conversion
// (9525 EMU/px). Keep in sync if those margins ever change.
const DOCX_PAGE_CONTENT_WIDTH_PX = 672; // 7.0in * 96px/in
// Leave a small buffer so a clamped image doesn't touch the page edge.
const DOCX_IMAGE_WIDTH_SAFETY_FACTOR = 0.95;

/**
 * If `width` (in raw CSS pixels) exceeds the page's printable width, scale
 * both `width` and `height` down proportionally so the image always fits
 * with a bit of margin. Non-numeric widths (e.g. percentages) are left
 * untouched — only the plain-pixel values produced by the resizable image
 * extension hit this path.
 */
export function clampImageDimensionsToPage(
  width: string | undefined,
  height: string | undefined,
): { width: string | undefined; height: string | undefined } {
  if (!width) return { width, height };

  const parsedWidth = parseFloat(width);
  if (!Number.isFinite(parsedWidth) || parsedWidth <= 0) {
    return { width, height };
  }

  const maxWidth = DOCX_PAGE_CONTENT_WIDTH_PX * DOCX_IMAGE_WIDTH_SAFETY_FACTOR;
  if (parsedWidth <= maxWidth) return { width, height };

  const scale = maxWidth / parsedWidth;
  const clampedWidth = String(Math.round(maxWidth));

  const parsedHeight = height ? parseFloat(height) : NaN;
  const clampedHeight = Number.isFinite(parsedHeight)
    ? String(Math.round(parsedHeight * scale))
    : height;

  return { width: clampedWidth, height: clampedHeight };
}

// Table/diagram markup lives in htmlPrimitives.ts (shared with the
// extension serializers without an import cycle); re-exported here.
export { renderHtmlTable, renderHtmlDiagram };

export function createHtmlRenderer(
  _theme: "light" | "dark" = "light",
): NodeVisitor {
  return {
    visitDocument: (children) => children.join(""),
    visitParagraph: (children) => `<p>${children.join("")}</p>`,
    visitHeading: (level, children) =>
      `<h${level}>${children.join("")}</h${level}>`,
    visitBlockquote: (children) =>
      `<blockquote>${children.join("")}</blockquote>`,
    visitBulletList: (items) => `<ul>${items.join("")}</ul>`,
    visitOrderedList: (items, start) =>
      `<ol start="${start}">${items.join("")}</ol>`,
    visitListItem: (children) => `<li>${children.join("")}</li>`,

    visitText: (text, marks) =>
      applyMarksHtml(escapeHtml(text), marks, escapeHtml),
    visitMarkedContent: (rendered, marks) =>
      applyMarksHtml(rendered, marks, escapeHtml),
    visitHardBreak: () => "<br>",
    visitHorizontalRule: () => "<hr>",

    visitLink: (href, _title, children) =>
      `<a href="${escapeHtml(href)}">${children.join("")}</a>`,

    visitCodeBlock: (lang, text) =>
      `<pre><code class="language-${escapeHtml(lang)}">${escapeHtml(text)}</code></pre>`,

    visitCodeInline: (text) => `<code>${escapeHtml(text)}</code>`,

    visitTable: (rows: TableRowData[]) => renderHtmlTable(rows),

    visitDiagram: (asset: DiagramAsset, _sourceCode: string) =>
      renderHtmlDiagram(asset),

    visitImage: (
      src: string,
      alt: string,
      ref: LocalImageRef | undefined,
      dimensions: { width?: string; height?: string } | undefined,
    ) => {
      const resolvedSrc = ref?.absolutePath
        ? `file://${ref.absolutePath}`
        : escapeHtml(src);
      const { width, height } = clampImageDimensionsToPage(
        dimensions?.width,
        dimensions?.height,
      );
      const widthAttr = width ? ` width="${escapeHtml(width)}"` : "";
      const heightAttr = height ? ` height="${escapeHtml(height)}"` : "";
      return `<img src="${resolvedSrc}" alt="${escapeHtml(alt)}"${widthAttr}${heightAttr}>`;
    },

    visitFrontmatter: () => "",

    visitUnknown: (nodeType: string) => {
      logWarn("[Flow][HtmlRenderer]", `Unknown node type: ${nodeType}`);
      return `<!-- unknown node: ${nodeType} -->`;
    },

    visitByExtension: (nodeType, node, ctx, walk) => {
      const ext = EXTENSION_SERIALIZERS[nodeType];
      if (!ext) return "";
      return ext.visitHtml(
        node as { attrs: unknown; content?: ProseMirrorJSON[] },
        ctx,
        walk,
      );
    },
  };
}
