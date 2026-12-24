/**
 * Leaf HTML-rendering primitives shared by htmlRenderer.ts and the extension
 * serializers in ../extensions/. They live here, not in htmlRenderer.ts,
 * because htmlRenderer.ts imports the extension registry — an extension
 * importing from htmlRenderer.ts closed an import cycle.
 */

import type { DiagramAsset, TableRowData } from "../types";

/**
 * Escape a table cell's text (3-entity variant: quotes are left alone since
 * cell content never lands inside an attribute).
 */
export function escapeCell(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Table markup shared by the generic table path and embedded spreadsheets. */
export function renderHtmlTable(rows: TableRowData[]): string {
  const rowsHtml = rows
    .map((row) => {
      const cells = row.cells
        .map((cell) =>
          cell.isHeader
            ? `<th><strong>${cell.content}</strong></th>`
            : `<td>${cell.content}</td>`,
        )
        .join("");
      return `<tr>${cells}</tr>`;
    })
    .join("");
  return `<table>${rowsHtml}</table>`;
}

/** Diagram markup shared by mermaid/drawio and linked-content diagrams. */
export function renderHtmlDiagram(asset: DiagramAsset): string {
  if (!asset.pngDataUrl) {
    return `<p>[diagram unavailable]</p>`;
  }
  return `<img src="${asset.pngDataUrl}" alt="diagram" style="max-width:100%">`;
}
