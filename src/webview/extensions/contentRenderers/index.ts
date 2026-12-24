// src/webview/extensions/contentRenderers/index.ts
import type { ContentRenderer } from "./types";

export type { ContentRenderer };

const _registry = new Map<string, ContentRenderer>();
const _byExtension = new Map<string, ContentRenderer>();

export const contentRendererRegistry: ReadonlyMap<string, ContentRenderer> =
  _registry;

export function registerRenderer(renderer: ContentRenderer): void {
  _registry.set(renderer.format, renderer);
  _byExtension.set(renderer.fileExtension, renderer);
  for (const ext of renderer.fileExtensions ?? [])
    _byExtension.set(ext, renderer);
}

export function getRendererByExtension(
  ext: string,
): ContentRenderer | undefined {
  return _byExtension.get(ext);
}
