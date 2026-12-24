/**
 * Shared type-aware node size hierarchy for the 2D and 3D graph renderers
 * (spec 184): note/document nodes are clearly the largest; tags, missing
 * notes, attachments/images and other non-document nodes are smaller, while
 * folders stay medium. Multipliers are relative to the degree-based base size
 * and still scale with the Node size setting.
 */
import type { NodeInfo } from "../protocol";
import { isMissingNode } from "./palette";

export const NODE_TYPE_SIZE_SCALE = {
  note: 1.35,
  tag: 0.6,
  missing: 0.72,
  folder: 0.85,
  other: 0.72,
} as const;

export function nodeTypeSizeScale(
  info: Pick<NodeInfo, "type" | "properties">,
): number {
  if (isMissingNode(info)) return NODE_TYPE_SIZE_SCALE.missing;
  switch (info.type) {
    case "note":
      return NODE_TYPE_SIZE_SCALE.note;
    case "tag":
      return NODE_TYPE_SIZE_SCALE.tag;
    case "folder":
      return NODE_TYPE_SIZE_SCALE.folder;
    default:
      return NODE_TYPE_SIZE_SCALE.other;
  }
}
