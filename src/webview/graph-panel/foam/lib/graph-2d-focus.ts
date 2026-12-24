/**
 * Pure focus-arc planning for the GPU 2D renderer (spec 184): highlighted
 * links become directional curved arcs (blue outbound / amber backlink) and
 * travelling sparks; dense focuses sample a bounded set and scale stroke.
 */
import type { Graph2DLink } from "./graph-2d-data";
import type { GraphStates, LinkState, NodeState, ResolvedStyle } from "./types";
import { getHighlightedLinkColor } from "./colors";

export const MAX_FOCUS_ARCS = 120;
export const ARC_SEGMENTS = 16;
export const SPARK_CAPACITY = MAX_FOCUS_ARCS * 3;

export interface FocusArcPlanItem {
  key: string;
  sourceId: string;
  targetId: string;
  isBacklink: boolean;
  color: string;
}

export interface FocusArcPlan {
  arcs: FocusArcPlanItem[];
  arcKeys: Set<string>;
  coreWidth: number;
  glowWidth: number;
  coreAlpha: number;
  glowAlpha: number;
  sparkCountPerArc: number;
}

export interface ArcControl {
  cx: number;
  cy: number;
  startT: number;
}

/** Arc stroke widths/alphas scale down for dense tag/neighbourhood focuses. */
export function focusArcStyle(arcCount: number): {
  coreWidth: number;
  glowWidth: number;
  coreAlpha: number;
  glowAlpha: number;
  sparkCountPerArc: number;
} {
  const dense = arcCount > 80;
  const scale = dense ? 0.72 : 1;
  return {
    coreWidth: 2.3 * scale,
    glowWidth: 7.6 * (arcCount > 60 ? 0.8 : 1),
    coreAlpha: 1.0 * (dense ? 0.82 : 1),
    glowAlpha: 0.4 * (dense ? 0.75 : 1),
    sparkCountPerArc: arcCount > 84 ? 1 : arcCount > 34 ? 2 : 3,
  };
}

/**
 * Plans focus arcs from graph link/node states. Mirrors the legacy 2D link
 * colour rule: a highlighted link into a highlighted node from a non-highlighted
 * source is a backlink (amber); other highlighted links are outbound (blue).
 */
export function planFocusArcs(
  links: readonly Pick<Graph2DLink, "key" | "sourceId" | "targetId">[],
  linkStates: ReadonlyMap<string, LinkState> | undefined,
  nodeStates: ReadonlyMap<string, NodeState> | undefined,
  style: ResolvedStyle,
): FocusArcPlan {
  const highlighted: Array<{
    link: Pick<Graph2DLink, "key" | "sourceId" | "targetId">;
    isBacklink: boolean;
  }> = [];
  if (linkStates && nodeStates) {
    const highlightedNodes = new Set<string>();
    for (const [id, state] of nodeStates) {
      if (state === "highlighted") highlightedNodes.add(id);
    }
    for (const link of links) {
      if (linkStates.get(link.key) !== "highlighted") continue;
      const isBacklink =
        highlightedNodes.has(link.targetId) &&
        !highlightedNodes.has(link.sourceId);
      highlighted.push({ link, isBacklink });
    }
  }

  const sampled =
    highlighted.length > MAX_FOCUS_ARCS
      ? Array.from({ length: MAX_FOCUS_ARCS }, (_, index) => {
          const sourceIndex = Math.floor(
            (index * highlighted.length) / MAX_FOCUS_ARCS,
          );
          return highlighted[sourceIndex];
        })
      : highlighted;

  const arcs: FocusArcPlanItem[] = sampled.map(({ link, isBacklink }) => ({
    key: link.key,
    sourceId: link.sourceId,
    targetId: link.targetId,
    isBacklink,
    color: getHighlightedLinkColor(isBacklink, style),
  }));
  const styleForCount = focusArcStyle(arcs.length);
  return {
    arcs,
    arcKeys: new Set(arcs.map((arc) => arc.key)),
    ...styleForCount,
  };
}

/**
 * Quadratic curve control for a focused link. Canonical source/target order
 * chooses the bend side so reciprocal links curve to opposite sides; the
 * start parameter leaves a clear gap around the focused core.
 */
export function arcControlFor(
  a: { x: number; y: number },
  b: { x: number; y: number },
  sourceId: string,
  targetId: string,
  originRadius: number,
  zoom: number,
): ArcControl {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length < 1e-4) {
    return { cx: a.x, cy: a.y, startT: 0.44 };
  }
  const dirX = dx / length;
  const dirY = dy / length;
  const sign = sourceId < targetId ? 1 : -1;
  const bend = sign * Math.min(length * 0.28, 72);
  const cx = (a.x + b.x) / 2 - dirY * bend;
  const cy = (a.y + b.y) / 2 + dirX * bend;
  const gap = Math.max(14, originRadius * 3.4 + 12 / Math.max(zoom, 0.5));
  const startT = Math.min(0.44, Math.max(0.06, gap / length));
  return { cx, cy, startT };
}

/** Point along a quadratic Bezier at parameter t. */
export function quadraticPoint(
  a: { x: number; y: number },
  c: { x: number; y: number },
  b: { x: number; y: number },
  t: number,
): { x: number; y: number } {
  const u = 1 - t;
  return {
    x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
    y: u * u * a.y + 2 * u * t * c.y + t * t * b.y,
  };
}

export function arcStateFromGraphStates(
  states: GraphStates | null | undefined,
): {
  nodeStates: ReadonlyMap<string, NodeState> | undefined;
  linkStates: ReadonlyMap<string, LinkState> | undefined;
} {
  if (!states) return { nodeStates: undefined, linkStates: undefined };
  return { nodeStates: states.nodeStates, linkStates: states.linkStates };
}
