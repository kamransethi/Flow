/**
 * Stitch an exportToSvg result into an Excalidraw snapshot as `__svgPreview`
 * so the persisted drawing JSON renders immediately on the next open. Pure;
 * shared by the host fence apply and the webview renderer.
 */
export function withExcalidrawSvgPreview(
  snapshot: string,
  svg: string | undefined,
): string {
  if (!snapshot || !svg) return snapshot;
  try {
    const data = JSON.parse(snapshot) as Record<string, unknown>;
    data.__svgPreview = svg;
    return JSON.stringify(data);
  } catch {
    return snapshot;
  }
}
