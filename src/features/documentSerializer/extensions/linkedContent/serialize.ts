import { nextDiagramId } from "../../../../shared/diagramIds";
import type { LinkedContentAttrs } from "../../../../shared/markdownExtensions";
import type {
  DiagramAsset,
  ProseMirrorJSON,
  TableRowData,
  WalkContext,
} from "../../types";
import {
  renderHtmlTable,
  renderHtmlDiagram,
  escapeCell,
} from "../../renderers/htmlPrimitives";
import { escapeHtml } from "../../renderers/markUtils";
import { logWarn } from "../../../../core/logger";
import { diagramLinkedPreviewFormats } from "../../../../shared/diagramFormats";

const LINKED_DIAGRAM_FORMATS = new Set(diagramLinkedPreviewFormats());

// Moved verbatim from the pre-registry walker.ts's module-level
// parseCsvText — only used by linkedContent's spreadsheet format, so it
// moves here entirely rather than staying in walker.ts.
function parseCsvText(text: string): string[][] {
  return text
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => {
      const cells: string[] = [];
      let cur = "";
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            cur += '"';
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === "," && !inQuotes) {
          cells.push(cur.trim());
          cur = "";
        } else {
          cur += ch;
        }
      }
      cells.push(cur.trim());
      return cells;
    });
}

// Moved verbatim from the pre-registry walker.ts's inline spreadsheet
// branch: strips the sheet-meta HTML comment before parsing the CSV body,
// builds header + data rows, and escapes each cell.
function buildTableRows(textContent: string): TableRowData[] {
  const csvBody = textContent
    .replace(/<!--\s*sheet-meta:[\s\S]*?-->/g, "")
    .trim();
  const rows = parseCsvText(csvBody);
  if (rows.length === 0) return [];
  const [headerRow, ...dataRows] = rows;
  return [
    {
      cells: headerRow.map((c) => ({ content: escapeCell(c), isHeader: true })),
    },
    ...dataRows.map((r) => ({
      cells: r.map((c) => ({ content: escapeCell(c), isHeader: false })),
    })),
  ];
}

function textOf(content: ProseMirrorJSON[] | undefined): string {
  return (content ?? []).map((c) => c.text ?? "").join("");
}

/**
 * linkedContent nodes have no `nodeId` attr in their addAttributes schema
 * (see src/webview/extensions/LinkedContentNode.ts) — the real ProseMirror
 * node never carries one. This mirrors the pre-registry walker.ts's
 * fallback: use the same sequential per-format counter
 * `collectDocumentPayload` uses so the asset-map lookup key matches.
 * The counter map is created once by the walker on the root ctx
 * (`ctx.linkedContentCounts`) and shared by reference, so it survives the
 * ctx copies renderers forward; it is never recreated here.
 */
function resolveAsset(
  ctx: WalkContext,
  format: string,
  explicitId: string | undefined,
): DiagramAsset {
  let nodeId = explicitId;
  if (!nodeId) {
    if (!ctx.linkedContentCounts) {
      throw new Error(
        "linkedContent: WalkContext.linkedContentCounts is missing; diagram ids must come from the walker's shared counter",
      );
    }
    nodeId = nextDiagramId(ctx.linkedContentCounts, format);
  }
  return ctx.assets.get(nodeId) ?? { nodeId, format, pngDataUrl: "" };
}

/**
 * The captured preview of a linked (external) diagram file, or null when the
 * format is not a diagram or no image was captured (the caller then keeps its
 * plain file reference). External diagrams count on their own
 * `<format>-external` sequence, which `collectDocumentPayload` reproduces, so
 * inline diagram ids never shift. The counter advances for every external
 * diagram, captured or not, to keep the two sides aligned.
 */
function resolveExternalAsset(
  ctx: WalkContext,
  format: string,
): DiagramAsset | null {
  if (!LINKED_DIAGRAM_FORMATS.has(format) || !ctx.linkedContentCounts) {
    return null;
  }
  const nodeId = nextDiagramId(ctx.linkedContentCounts, `${format}-external`);
  const asset = ctx.assets.get(nodeId);
  return asset?.pngDataUrl ? asset : null;
}

function readNodeId(attrs: LinkedContentAttrs): string | undefined {
  // Real attrs schema has no `nodeId` field (see LinkedContentAttrs), but
  // test fixtures and any future producer may still set one — read it
  // dynamically the same way the pre-registry walker.ts did.
  return (attrs as unknown as { nodeId?: string }).nodeId;
}

/**
 * Renders linkedContent for HTML export (PDF + DOCX).
 */
export function visitHtml(
  node: { attrs: LinkedContentAttrs; content?: ProseMirrorJSON[] },
  ctx: WalkContext,
  _walk: (child: ProseMirrorJSON) => string,
): string {
  const format = node.attrs.format;
  const mode = node.attrs.mode ?? "inline";

  // PDF/Word export cannot embed a linked .xlsx workbook — its content
  // crosses the postMessage boundary as opaque binary bytes (see
  // spreadsheetRenderer.ts's buildDraftPayload), so this must never fall
  // into the CSV table path below. Rendering a large/binary-backed
  // "spreadsheet" as one giant unbroken text run has caused Word exports to
  // hang, so it's skipped with a note instead of attempted.
  if (mode === "external" && format === "spreadsheet") {
    const name = node.attrs.name ?? "";
    return `<p>📊 <strong>${escapeHtml(
      name,
    )}</strong> — Excel/spreadsheet files are not included in PDF/Word export yet (skipped)</p>`;
  }

  if (mode === "external") {
    const preview = resolveExternalAsset(ctx, format);
    if (preview) return renderHtmlDiagram(preview);
    const name = node.attrs.name ?? "";
    return `<p>📄 <strong>${escapeHtml(name)}</strong> (external ${escapeHtml(
      format,
    )} file)</p>`;
  }

  const textContent = textOf(node.content);

  if (LINKED_DIAGRAM_FORMATS.has(format)) {
    const asset = resolveAsset(ctx, format, readNodeId(node.attrs));
    return renderHtmlDiagram(asset);
  }

  // Export decision (spec 198 FR-010): forms export as their JSON schema in a
  // preformatted block. The live form-js renderer is DOM-only and PDF/DOCX
  // cannot run it; the schema stays readable and faithful, and the block is
  // never silently dropped.
  if (format === "form") {
    if (!textContent.trim()) return "";
    return `<pre><code class="language-form">${escapeHtml(textContent)}</code></pre>`;
  }

  if (format === "spreadsheet") {
    const rows = buildTableRows(textContent);
    return rows.length === 0 ? "" : renderHtmlTable(rows);
  }

  // Warn instead of silently returning "".
  logWarn("[Flow][Serializer]", `Unknown format: ${format}`);
  return "";
}
