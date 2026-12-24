/**
 * Seam between export (webview utils) and the Mermaid extension: the
 * extension registers a renderer that always produces the light built-in
 * theme; export calls it without importing the extension.
 */

type MermaidExportRenderer = (source: string) => Promise<string | null>;

let renderer: MermaidExportRenderer | null = null;

export function registerMermaidExportRenderer(
  next: MermaidExportRenderer,
): void {
  renderer = next;
}

/** Light-theme SVG markup for the source; null when none is registered or it fails. */
export async function renderMermaidForExport(
  source: string,
): Promise<string | null> {
  return renderer ? renderer(source) : null;
}
