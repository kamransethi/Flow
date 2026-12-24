import { rgb, hsl } from "d3-color";
import type { RGBColor } from "d3-color";
import type { NodeInfo, GroupRule } from "../protocol";
import type { ResolvedStyle } from "./types";
import {
  isMissingNode,
  resolveNodeCategory,
  type GraphPalette,
} from "./palette";

/** Opacity of nodes outside the focus (hover, selection, Find). */
export const LESSENED_NODE_OPACITY = 0.2;
/** Opacity of a regular (unfocused) link. */
export const REGULAR_LINK_OPACITY = 0.6;
/** Opacity of links outside the focus. */
export const LESSENED_LINK_OPACITY = 0.1;
/** Opacity of a regular link into a missing note (faded coral). */
export const MISSING_LINK_OPACITY = 0.55;

/** Screen-pixel geometry of the missing-note ring and its edges (mockup: dash 3 2). */
export const MISSING_RING_DASH_PX: readonly [number, number] = [3, 2];
export const MISSING_RING_WIDTH_PX = 1.5;
export const FOCUS_RING_WIDTH_PX = 2;

export function getNodeTypeColor(type: string, style: ResolvedStyle): string {
  return style.node[type] ?? style.node["note"];
}

const EMPTY_DIRECTORY_COLORS = new Map<string, string>();
const fallbackPalettes = new WeakMap<ResolvedStyle, GraphPalette>();

/** The style's palette, or one derived from its node colours (tests, old styles). */
export function paletteOf(style: ResolvedStyle): GraphPalette {
  if (style.palette) return style.palette;
  let palette = fallbackPalettes.get(style);
  if (!palette) {
    const node = style.node;
    palette = {
      categorical: [],
      other: node.placeholder,
      note: node.note,
      tag: node.tag,
      attachment: node.attachment ?? node.note,
      image: node.image ?? node.note,
      folder: node.folder ?? node.note,
      missing: node.placeholder,
      active: style.highlightedForeground,
      backlink: style.highlightedForeground,
      linkActive: style.highlightedForeground,
      icon: style.background,
      labelMuted: style.labelColor ?? style.lineColor,
      labelActive: style.labelColor ?? style.lineColor,
      labelMissing: node.placeholder,
    };
    fallbackPalettes.set(style, palette);
  }
  return palette;
}

/** The node's base colour: one categorical palette honouring "Color by". */
export function getNodeBaseColor(
  nodeInfo: NodeInfo,
  style: ResolvedStyle,
  colorMode: "none" | "directory" | "type",
  groups: readonly GroupRule[] = [],
): string {
  return resolveNodeCategory(nodeInfo, {
    colorBy: colorMode,
    palette: paletteOf(style),
    directoryColors: style.directoryColors ?? EMPTY_DIRECTORY_COLORS,
    groups,
  }).color;
}

export interface NodePaint {
  fill: RGBColor;
  border: RGBColor;
  /** Hover/selection: a solid ring around the node; the group fill stays. */
  focusRing: RGBColor | null;
  /** Missing note: stroke a dashed ring in `fill`, never fill a disc. */
  dashed: boolean;
}

export function getNodeFillAndBorder(
  nodeInfo: NodeInfo,
  state: "regular" | "highlighted" | "lessened",
  style: ResolvedStyle,
  colorMode: "none" | "directory" | "type",
  groups: readonly GroupRule[] = [],
): NodePaint {
  const typeFill = rgb(getNodeBaseColor(nodeInfo, style, colorMode, groups));
  const dashed = isMissingNode(nodeInfo);

  switch (state) {
    case "regular":
      return { fill: typeFill, border: typeFill, focusRing: null, dashed };
    case "lessened": {
      const faded = typeFill.copy({
        opacity: LESSENED_NODE_OPACITY,
      }) as RGBColor;
      return { fill: faded, border: faded, focusRing: null, dashed };
    }
    case "highlighted":
      return {
        fill: typeFill,
        border: typeFill,
        focusRing: rgb(paletteOf(style).labelActive),
        dashed,
      };
  }
}

/** The text under a node: a missing note reads "<name> (missing)". */
export function getNodeLabelText(nodeInfo: NodeInfo): string {
  const label = nodeInfo.displayLabel ?? nodeInfo.title;
  return isMissingNode(nodeInfo) ? `${label} (missing)` : label;
}

/**
 * Label colour: muted when unfocused, bright when hovered or selected, and
 * coral for a missing note (spec 130); `opacity` fades it.
 */
export function getNodeLabelColor(
  state: "regular" | "highlighted" | "lessened",
  opacity: number,
  style: ResolvedStyle,
  missing = false,
): RGBColor {
  const palette = paletteOf(style);
  const token = missing
    ? palette.labelMissing
    : state === "highlighted"
      ? palette.labelActive
      : palette.labelMuted;
  return rgb(token).copy({
    opacity: state === "highlighted" ? 1 : opacity,
  }) as RGBColor;
}

/** Highlighted link colour: backlinks (into the focused note) differ from outbound links. */
export function getHighlightedLinkColor(
  isBacklink: boolean,
  style: ResolvedStyle,
): string {
  const palette = paletteOf(style);
  return isBacklink ? palette.backlink : palette.linkActive;
}

/** A link into a missing note: drawn dashed and in faded coral (spec 130). */
export function isMissingLink(
  link: { isResolved?: boolean },
  target: Pick<NodeInfo, "type" | "properties"> | undefined,
): boolean {
  return link.isResolved !== true && !!target && isMissingNode(target);
}

/** Tooltip subtitle for a graph node: tag, missing note or workspace path. */
export function tooltipMeta(info: NodeInfo): string {
  if (info.type === "tag") return "Tag \u00b7 linked across folders";
  if (isMissingNode(info)) return "Missing note";
  const sep = info.id.lastIndexOf("::");
  const path = sep === -1 ? info.id : info.id.slice(sep + 2);
  return path.replace(/\\/g, "/") || info.type;
}

export function getLinkColor(
  linkState: "regular" | "highlighted" | "lessened",
  sourceType: string,
  targetType: string,
  style: ResolvedStyle,
  missing = false,
): string {
  switch (linkState) {
    case "regular":
      if (missing) {
        return rgb(paletteOf(style).missing)
          .copy({ opacity: MISSING_LINK_OPACITY })
          .toString();
      }
      if (sourceType === "tag" && targetType === "tag") {
        return hsl(getNodeTypeColor("tag", style))
          .copy({ opacity: REGULAR_LINK_OPACITY })
          .toString();
      }
      return hsl(style.lineColor)
        .copy({ opacity: REGULAR_LINK_OPACITY })
        .toString();
    case "highlighted":
      return getHighlightedLinkColor(false, style);
    case "lessened":
      return hsl(missing ? paletteOf(style).missing : style.lineColor)
        .copy({ opacity: LESSENED_LINK_OPACITY })
        .toString();
  }
}
