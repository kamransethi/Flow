/**
 * Canvas2D scene painting for the 2D graph engine (spec 221). Draws
 * constant screen-space nodes, base links, curved focus arcs and travelling
 * particles from graph data, states and the shared --graph-* palette.
 */
import { rgb } from "d3-color";
import type { GroupRule } from "../protocol";
import type { CameraViewport, Graph2DCameraState } from "./graph-2d-camera";
import { graphToScreen } from "./graph-2d-camera";
import type { Graph2DData, Graph2DNode } from "./graph-2d-data";
import { graph2DScreenRadius } from "./graph-2d-data";
import type { FocusArcPlan } from "./graph-2d-focus";
import {
  ARC_SEGMENTS,
  SPARK_CAPACITY,
  arcControlFor,
  quadraticPoint,
} from "./graph-2d-focus";
import type { EntranceRenderState } from "./graph-2d-entrance";
import { easeOutCubic } from "./graph-2d-bloom";
import {
  FOCUS_RING_WIDTH_PX,
  MISSING_RING_DASH_PX,
  MISSING_RING_WIDTH_PX,
  getHighlightedLinkColor,
  getLinkColor,
  getNodeFillAndBorder,
} from "./colors";
import type {
  GraphStates,
  LinkAnimation,
  LinkState,
  ResolvedStyle,
} from "./types";

const BASE_LINK_WIDTH = 1.08;
const REGULAR_LINK_ALPHA = 0.73;
const DENSE_LINK_ALPHA = 0.45;
const DENSE_NODE_COUNT = 900;
const SPARK_SIZE = 2.7;

export interface CanvasSceneInput {
  data: Graph2DData;
  states: GraphStates | null;
  style: ResolvedStyle;
  groups: readonly GroupRule[];
  camera: Graph2DCameraState;
  viewport: CameraViewport;
  dpr: number;
  focusPlan: FocusArcPlan | null;
  linkWidthMultiplier: number;
  animation: LinkAnimation;
  reducedMotion: boolean;
  time: number;
  background: string;
  entrance?: EntranceRenderState | null;
}

interface ScreenNode {
  node: Graph2DNode;
  x: number;
  y: number;
  r: number;
}

interface SparkCurve {
  a: { x: number; y: number };
  c: { x: number; y: number };
  b: { x: number; y: number };
  t0: number;
  t1: number;
  color: string;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Keep a colour's own opacity and multiply it by `alpha`. */
function cssAlpha(color: string, alpha: number): string {
  const parsed = rgb(color);
  return parsed
    .copy({ opacity: clamp01((parsed.opacity ?? 1) * alpha) })
    .toString();
}

function baseLinkWidth(style: ResolvedStyle, multiplier: number): number {
  return Math.max(0, style.lineWidth * multiplier * 1.35);
}

function linkWidthFor(
  state: LinkState,
  missing: boolean,
  style: ResolvedStyle,
  multiplier: number,
): number {
  const base = baseLinkWidth(style, multiplier);
  if (state === "highlighted") return base * 1.45;
  if (missing) return base * 1.05;
  return base;
}

function isOffscreen(
  x: number,
  y: number,
  margin: number,
  viewport: CameraViewport,
): boolean {
  return (
    x < -margin ||
    x > viewport.width + margin ||
    y < -margin ||
    y > viewport.height + margin
  );
}

function bothOffscreen(
  a: ScreenNode,
  b: ScreenNode,
  viewport: CameraViewport,
): boolean {
  const margin = 24;
  const aOut = isOffscreen(a.x, a.y, margin, viewport);
  const bOut = isOffscreen(b.x, b.y, margin, viewport);
  if (!aOut || !bOut) return false;
  const sameSide =
    (a.x < 0 && b.x < 0) ||
    (a.x > viewport.width && b.x > viewport.width) ||
    (a.y < 0 && b.y < 0) ||
    (a.y > viewport.height && b.y > viewport.height);
  return sameSide;
}

/** Number of travelling particles configured for the current focus plan. */
export function focusSparkCount(
  plan: FocusArcPlan | null,
  animation: LinkAnimation,
  reducedMotion: boolean,
): number {
  if (!plan || animation === "off" || reducedMotion) return 0;
  return Math.min(SPARK_CAPACITY, plan.arcs.length * plan.sparkCountPerArc);
}

function projectNodes(input: CanvasSceneInput): Map<string, ScreenNode> {
  const projected = new Map<string, ScreenNode>();
  for (const node of input.data.nodes) {
    const point = graphToScreen(
      input.camera,
      { x: node.x ?? 0, y: node.y ?? 0 },
      input.viewport,
    );
    projected.set(node.id, {
      node,
      x: point.x,
      y: point.y,
      r: graph2DScreenRadius(node),
    });
  }
  return projected;
}

function drawBaseLinks(
  ctx: CanvasRenderingContext2D,
  input: CanvasSceneInput,
  projected: ReadonlyMap<string, ScreenNode>,
): void {
  const { data, states, style, viewport, focusPlan } = input;
  const dense = data.nodes.length > DENSE_NODE_COUNT;
  const arcKeys = focusPlan?.arcKeys;
  ctx.save();
  ctx.lineCap = "round";
  for (const link of data.links) {
    const source = projected.get(link.sourceId);
    const target = projected.get(link.targetId);
    if (!source || !target) continue;
    if (bothOffscreen(source, target, viewport)) continue;
    const state = states?.linkStates.get(link.key) ?? "regular";
    if (state === "highlighted" && arcKeys?.has(link.key)) continue;

    let colorCss: string;
    if (state === "highlighted") {
      const sourceState = states?.nodeStates.get(link.sourceId) ?? "regular";
      const targetState = states?.nodeStates.get(link.targetId) ?? "regular";
      const isBacklink =
        targetState === "highlighted" && sourceState !== "highlighted";
      colorCss = getHighlightedLinkColor(isBacklink, style);
    } else {
      colorCss = getLinkColor(
        state,
        source.node.info.type,
        target.node.info.type,
        style,
        link.isMissing,
      );
    }
    let alpha = 1;
    if (link.isMissing && state === "regular") alpha = 1.15;
    else if (state !== "highlighted") {
      alpha = dense ? DENSE_LINK_ALPHA : REGULAR_LINK_ALPHA;
    }
    alpha *= input.entrance?.linkAlpha ?? 1;
    const width = linkWidthFor(
      state,
      link.isMissing,
      style,
      input.linkWidthMultiplier,
    );
    if (width <= 0) continue;
    ctx.strokeStyle = cssAlpha(colorCss, alpha);
    ctx.lineWidth = width;
    ctx.setLineDash(link.isMissing && state === "regular" ? [4, 3] : []);
    ctx.beginPath();
    ctx.moveTo(source.x, source.y);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawNodes(
  ctx: CanvasRenderingContext2D,
  input: CanvasSceneInput,
  projected: ReadonlyMap<string, ScreenNode>,
): void {
  const { states, style, groups, viewport } = input;
  const entrance = input.entrance;
  for (const screen of projected.values()) {
    const { node, x, y, r } = screen;
    if (isOffscreen(x, y, r + 10, viewport)) continue;
    const reveal = entrance?.nodeReveal.get(node.id) ?? 1;
    if (reveal <= 0.01) continue;
    const state = states?.nodeStates.get(node.id) ?? "regular";
    const paint = getNodeFillAndBorder(
      node.info,
      state,
      style,
      style.colorMode ?? "type",
      groups,
    );
    ctx.save();
    ctx.globalAlpha = reveal;
    if (paint.dashed) {
      ctx.strokeStyle = paint.fill.toString();
      ctx.lineWidth = MISSING_RING_WIDTH_PX;
      ctx.setLineDash([MISSING_RING_DASH_PX[0], MISSING_RING_DASH_PX[1]]);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = paint.fill.toString();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (paint.focusRing) {
      ctx.setLineDash([]);
      ctx.strokeStyle = paint.focusRing.toString();
      ctx.lineWidth = FOCUS_RING_WIDTH_PX;
      ctx.beginPath();
      ctx.arc(x, y, r + 3.2, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawFocusArcs(
  ctx: CanvasRenderingContext2D,
  input: CanvasSceneInput,
  projected: ReadonlyMap<string, ScreenNode>,
): SparkCurve[] {
  const plan = input.focusPlan;
  if (!plan || plan.arcs.length === 0) return [];
  const entranceAlpha = input.entrance?.linkAlpha ?? 1;
  const widthScale = Math.min(
    1.6,
    Math.max(
      0.5,
      baseLinkWidth(input.style, input.linkWidthMultiplier) / BASE_LINK_WIDTH,
    ),
  );
  const curves: SparkCurve[] = [];
  ctx.save();
  ctx.lineCap = "round";
  for (const arc of plan.arcs) {
    const source = projected.get(arc.sourceId);
    const target = projected.get(arc.targetId);
    if (!source || !target) continue;
    const sourceGraph = {
      x: source.node.x ?? 0,
      y: source.node.y ?? 0,
    };
    const targetGraph = {
      x: target.node.x ?? 0,
      y: target.node.y ?? 0,
    };
    const origin = arc.isBacklink ? target : source;
    const control = arcControlFor(
      sourceGraph,
      targetGraph,
      arc.sourceId,
      arc.targetId,
      origin.node.radius,
      input.camera.zoom,
    );
    const t0 = arc.isBacklink ? 0 : control.startT;
    const t1 = arc.isBacklink ? 1 - control.startT : 1;
    if (t1 - t0 <= 0.02) continue;
    const a = { x: source.x, y: source.y };
    const b = { x: target.x, y: target.y };
    const c = graphToScreen(
      input.camera,
      { x: control.cx, y: control.cy },
      input.viewport,
    );
    ctx.beginPath();
    for (let seg = 0; seg <= ARC_SEGMENTS; seg++) {
      const t = t0 + ((t1 - t0) * seg) / ARC_SEGMENTS;
      const point = quadraticPoint(a, c, b, t);
      if (seg === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    }
    ctx.strokeStyle = cssAlpha(arc.color, plan.glowAlpha * entranceAlpha);
    ctx.lineWidth = plan.glowWidth * widthScale;
    ctx.stroke();
    ctx.strokeStyle = cssAlpha(arc.color, plan.coreAlpha * entranceAlpha);
    ctx.lineWidth = plan.coreWidth * widthScale;
    ctx.stroke();
    curves.push({ a, c, b, t0, t1, color: arc.color });
  }
  ctx.restore();
  return curves;
}

function drawSparks(
  ctx: CanvasRenderingContext2D,
  input: CanvasSceneInput,
  curves: readonly SparkCurve[],
): void {
  if (
    curves.length === 0 ||
    input.animation === "off" ||
    input.reducedMotion ||
    !input.focusPlan
  ) {
    return;
  }
  const perArc = input.focusPlan.sparkCountPerArc;
  let drawn = 0;
  ctx.save();
  for (let curveIndex = 0; curveIndex < curves.length; curveIndex++) {
    const curve = curves[curveIndex];
    for (let s = 0; s < perArc; s++) {
      if (drawn >= SPARK_CAPACITY) break;
      const phase = s / Math.max(1, perArc) + ((curveIndex * 7) % 11) * 0.07;
      const speed = 0.72 + ((curveIndex * 13) % 5) * 0.08;
      const progress = (input.time * 0.55 * speed + phase) % 1;
      const t =
        input.animation === "reverse"
          ? curve.t1 - progress * (curve.t1 - curve.t0)
          : curve.t0 + progress * (curve.t1 - curve.t0);
      const point = quadraticPoint(curve.a, curve.c, curve.b, t);
      const fade = Math.min(1, progress * 5) * Math.min(1, (1 - progress) * 6);
      ctx.fillStyle = rgb(curve.color)
        .brighter(0.8)
        .copy({ opacity: fade })
        .toString();
      ctx.beginPath();
      ctx.arc(point.x, point.y, SPARK_SIZE, 0, Math.PI * 2);
      ctx.fill();
      drawn++;
    }
  }
  ctx.restore();
}

const HALO_MAX_RADIUS_FACTOR = 0.46;
const HALO_GLOW_RADIUS = 150;

function drawHalo(
  ctx: CanvasRenderingContext2D,
  input: CanvasSceneInput,
): void {
  const halo = input.entrance?.halo;
  if (!halo) return;
  const t = clamp01(halo.progress);
  if (t <= 0 || t >= 1) return;
  const center = graphToScreen(
    input.camera,
    { x: halo.x, y: halo.y },
    input.viewport,
  );
  const maxR =
    Math.min(input.viewport.width, input.viewport.height) *
    HALO_MAX_RADIUS_FACTOR;
  const r1 = 24 + easeOutCubic(t) * maxR;
  const r2 = 12 + easeOutCubic(clamp01(t * 1.25)) * maxR * 0.72;
  const gold = rgb(getHighlightedLinkColor(true, input.style));
  const blue = rgb(getHighlightedLinkColor(false, input.style));
  ctx.save();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = gold.copy({ opacity: 0.4 * (1 - t) }).toString();
  ctx.beginPath();
  ctx.arc(center.x, center.y, r1, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = blue.copy({ opacity: 0.3 * (1 - t) }).toString();
  ctx.beginPath();
  ctx.arc(center.x, center.y, r2, 0, Math.PI * 2);
  ctx.stroke();
  const glow = ctx.createRadialGradient(
    center.x,
    center.y,
    0,
    center.x,
    center.y,
    HALO_GLOW_RADIUS,
  );
  glow.addColorStop(0, blue.copy({ opacity: 0.16 * (1 - t) }).toString());
  glow.addColorStop(1, blue.copy({ opacity: 0 }).toString());
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(center.x, center.y, HALO_GLOW_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function clearGraph2DCanvas(
  ctx: CanvasRenderingContext2D,
  viewport: CameraViewport,
  dpr: number,
  background: string,
): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, viewport.width, viewport.height);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, viewport.width, viewport.height);
}

export function drawGraph2DScene(
  ctx: CanvasRenderingContext2D,
  input: CanvasSceneInput,
): void {
  clearGraph2DCanvas(ctx, input.viewport, input.dpr, input.background);
  if (input.data.nodes.length === 0) return;
  drawHalo(ctx, input);
  const projected = projectNodes(input);
  drawBaseLinks(ctx, input, projected);
  const curves = drawFocusArcs(ctx, input, projected);
  drawNodes(ctx, input, projected);
  drawSparks(ctx, input, curves);
}
