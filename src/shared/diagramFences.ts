/**
 * Shared descriptors for diagram fence/card formats. Pure data, no engine
 * imports: webview cards, the export collector and host code read the
 * generated registry capability map instead of keeping per-format lists.
 */

import {
  DIAGRAM_FORMATS,
  type DiagramFormatId,
} from "./diagramRegistry.generated";

export type DiagramRenderOutput = "svg" | "png";

export type DiagramFenceFormat = DiagramFormatId;

export interface DiagramFenceDescriptor {
  format: DiagramFenceFormat;
  /** Own TipTap node name, or null for linked-content-only formats. */
  nodeType: string | null;
  /** LinkedContent `format` attr this descriptor renders, or null. */
  linkedFormat: string | null;
  /** Rendered markup the editor shows and exports capture. */
  output: DiagramRenderOutput;
  /** Edited in place with the shared split text-diagram card. */
  inlineTextCard: boolean;
  /** Can open its rendered SVG in the diagram viewer tab. */
  viewer: boolean;
  /** Linked preview selector when the card renders its own SVG. */
  previewSvgSelector: string | null;
  /** Exports capture an external linked file's preview too. */
  externalPreview: boolean;
}

type FormatEntry = (typeof DIAGRAM_FORMATS)[number];
type DescriptorMap = {
  [K in FormatEntry as K["id"]]: K["descriptor"];
};

export const DIAGRAM_FENCE_DESCRIPTORS = Object.fromEntries(
  DIAGRAM_FORMATS.map((format) => [format.id, format.descriptor]),
) as DescriptorMap;

const DESCRIPTORS: readonly DiagramFenceDescriptor[] = Object.values(
  DIAGRAM_FENCE_DESCRIPTORS,
) as readonly DiagramFenceDescriptor[];

export function diagramFenceDescriptor(
  format: string,
): DiagramFenceDescriptor | undefined {
  return DESCRIPTORS.find((descriptor) => descriptor.format === format);
}

export function isDiagramNodeType(name: string): boolean {
  return DESCRIPTORS.some((descriptor) => descriptor.nodeType === name);
}

export function isInlineLinkedDiagramFormat(format: string): boolean {
  const descriptor = diagramFenceDescriptor(format);
  return Boolean(
    descriptor &&
    descriptor.nodeType === null &&
    descriptor.linkedFormat === format,
  );
}

export function isExternalPreviewDiagramFormat(format: string): boolean {
  return diagramFenceDescriptor(format)?.externalPreview === true;
}

export function previewSvgSelectorFor(format: string): string | null {
  return diagramFenceDescriptor(format)?.previewSvgSelector ?? null;
}
