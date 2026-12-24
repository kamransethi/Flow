/**
 * Instanced three.js scene for the GPU 2D graph renderer (spec 184): node
 * discs/rings, additive halo points, batched links, curved focus arcs and
 * travelling spark points. Buffers are updated on demand from graph state.
 */
import * as THREE from "three";
import type { GroupRule } from "../protocol";
import type { Graph2DData, Graph2DLink, Graph2DNode } from "./graph-2d-data";
import {
  ARC_SEGMENTS,
  MAX_FOCUS_ARCS,
  SPARK_CAPACITY,
  arcControlFor,
  quadraticPoint,
  type FocusArcPlan,
} from "./graph-2d-focus";
import {
  createHaloMaterial,
  createLinkMaterial,
  createNodeMaterial,
  createSparkMaterial,
  linearFromCss,
} from "./graph-2d-shaders";
import {
  getHighlightedLinkColor,
  getLinkColor,
  getNodeFillAndBorder,
  paletteOf,
} from "./colors";
import { isMissingNode } from "./palette";
import type { GraphStates, LinkState, NodeState, ResolvedStyle } from "./types";

const BASE_LINK_WIDTH = 1.08;
const REGULAR_LINK_ALPHA = 0.73;
const DENSE_LINK_ALPHA = 0.45;

export interface SceneStyleInput {
  style: ResolvedStyle;
  groups: readonly GroupRule[];
  states: GraphStates | null;
  focusPlan: FocusArcPlan;
  linkWidthMultiplier: number;
}

export interface ArcCurve {
  ax: number;
  ay: number;
  cx: number;
  cy: number;
  bx: number;
  by: number;
  t0: number;
  t1: number;
  isBacklink: boolean;
  color: [number, number, number];
}

export interface SparkSpec {
  arcIndex: number;
  phase: number;
  speed: number;
  t0: number;
  t1: number;
  size: number;
  alpha: number;
}

function makeQuadGeometry(
  kind: "node" | "segment",
): THREE.InstancedBufferGeometry {
  const geo = new THREE.InstancedBufferGeometry();
  const positions =
    kind === "segment"
      ? new Float32Array([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0])
      : new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]);
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  return geo;
}

function addInstancedAttr(
  geo: THREE.InstancedBufferGeometry,
  array: Float32Array,
  itemSize: number,
  name: string,
): THREE.InstancedBufferAttribute {
  const attr = new THREE.InstancedBufferAttribute(array, itemSize);
  attr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute(name, attr);
  return attr;
}

function mark(
  attr: THREE.BufferAttribute | THREE.InstancedBufferAttribute,
): void {
  attr.needsUpdate = true;
}

function endpointNode(
  data: Graph2DData,
  link: Graph2DLink,
  endpoint: "source" | "target",
): Graph2DNode | undefined {
  const end = link[endpoint];
  if (typeof end === "object") return end;
  return data.byId.get(endpoint === "source" ? link.sourceId : link.targetId);
}

export class Graph2DScene {
  readonly root = new THREE.Group();
  private readonly linkMaterial = createLinkMaterial();
  private readonly nodeMaterial = createNodeMaterial();
  private readonly haloMaterial = createHaloMaterial();
  private readonly sparkMaterial = createSparkMaterial();

  private data: Graph2DData | null = null;
  private styleInput: SceneStyleInput | null = null;
  private focusPlan: FocusArcPlan | null = null;
  private nodes: Graph2DNode[] = [];
  private links: Graph2DLink[] = [];

  private nodeMesh: THREE.Mesh | null = null;
  private haloPoints: THREE.Points | null = null;
  private baseLinkMesh: THREE.Mesh | null = null;
  private arcMesh: THREE.Mesh | null = null;
  private sparkPoints: THREE.Points | null = null;

  private nodeBuffers!: {
    center: THREE.InstancedBufferAttribute;
    radius: THREE.InstancedBufferAttribute;
    fill: THREE.InstancedBufferAttribute;
    alpha: THREE.InstancedBufferAttribute;
    kind: THREE.InstancedBufferAttribute;
    ringColor: THREE.InstancedBufferAttribute;
    ringAlpha: THREE.InstancedBufferAttribute;
  };
  private haloBuffers!: {
    position: THREE.BufferAttribute;
    color: THREE.BufferAttribute;
    size: THREE.BufferAttribute;
    intensity: THREE.BufferAttribute;
  };
  private baseLinkBuffers!: {
    start: THREE.InstancedBufferAttribute;
    end: THREE.InstancedBufferAttribute;
    color: THREE.InstancedBufferAttribute;
    alpha: THREE.InstancedBufferAttribute;
    width: THREE.InstancedBufferAttribute;
    dash: THREE.InstancedBufferAttribute;
  };
  private arcBuffers!: {
    start: THREE.InstancedBufferAttribute;
    end: THREE.InstancedBufferAttribute;
    color: THREE.InstancedBufferAttribute;
    alpha: THREE.InstancedBufferAttribute;
    width: THREE.InstancedBufferAttribute;
    dash: THREE.InstancedBufferAttribute;
  };
  private sparkBuffers!: {
    position: THREE.BufferAttribute;
    color: THREE.BufferAttribute;
    size: THREE.BufferAttribute;
    alpha: THREE.BufferAttribute;
  };

  private arcCurves: ArcCurve[] = [];
  private sparkSpecs: SparkSpec[] = [];
  private arcWidthScale = 1;
  private sparkCount = 0;

  setCameraZoom(zoom: number): void {
    this.cameraZoom = zoom;
  }

  private geometryMeshes(): Array<THREE.Mesh | THREE.Points> {
    return [
      this.baseLinkMesh,
      this.haloPoints,
      this.nodeMesh,
      this.arcMesh,
      this.sparkPoints,
    ].filter((m): m is THREE.Mesh | THREE.Points => m !== null);
  }

  private clearObjects(): void {
    for (const object of this.geometryMeshes()) {
      this.root.remove(object);
      object.geometry.dispose();
    }
    this.nodeMesh = null;
    this.haloPoints = null;
    this.baseLinkMesh = null;
    this.arcMesh = null;
    this.sparkPoints = null;
  }

  setData(data: Graph2DData): void {
    this.clearObjects();
    this.data = data;
    this.nodes = data.nodes;
    this.links = data.links;
    const nodeCount = this.nodes.length;
    const linkCount = this.links.length;
    const arcCapacity = MAX_FOCUS_ARCS * ARC_SEGMENTS * 2;

    const nodeGeometry = makeQuadGeometry("node");
    nodeGeometry.instanceCount = nodeCount;
    this.nodeBuffers = {
      center: addInstancedAttr(
        nodeGeometry,
        new Float32Array(nodeCount * 2),
        2,
        "aCenter",
      ),
      radius: addInstancedAttr(
        nodeGeometry,
        new Float32Array(nodeCount),
        1,
        "aRadius",
      ),
      fill: addInstancedAttr(
        nodeGeometry,
        new Float32Array(nodeCount * 3),
        3,
        "aFill",
      ),
      alpha: addInstancedAttr(
        nodeGeometry,
        new Float32Array(nodeCount),
        1,
        "aAlpha",
      ),
      kind: addInstancedAttr(
        nodeGeometry,
        new Float32Array(nodeCount),
        1,
        "aKind",
      ),
      ringColor: addInstancedAttr(
        nodeGeometry,
        new Float32Array(nodeCount * 3),
        3,
        "aRingColor",
      ),
      ringAlpha: addInstancedAttr(
        nodeGeometry,
        new Float32Array(nodeCount),
        1,
        "aRingAlpha",
      ),
    };
    this.nodeMesh = new THREE.Mesh(nodeGeometry, this.nodeMaterial);
    this.nodeMesh.frustumCulled = false;
    this.nodeMesh.renderOrder = 3;
    this.root.add(this.nodeMesh);

    const haloGeometry = new THREE.BufferGeometry();
    this.haloBuffers = {
      position: new THREE.BufferAttribute(new Float32Array(nodeCount * 3), 3),
      color: new THREE.BufferAttribute(new Float32Array(nodeCount * 3), 3),
      size: new THREE.BufferAttribute(new Float32Array(nodeCount), 1),
      intensity: new THREE.BufferAttribute(new Float32Array(nodeCount), 1),
    };
    for (const [name, attr] of [
      ["position", this.haloBuffers.position],
      ["aColor", this.haloBuffers.color],
      ["aSize", this.haloBuffers.size],
      ["aIntensity", this.haloBuffers.intensity],
    ] as const) {
      attr.setUsage(THREE.DynamicDrawUsage);
      haloGeometry.setAttribute(name, attr);
    }
    this.haloPoints = new THREE.Points(haloGeometry, this.haloMaterial);
    this.haloPoints.frustumCulled = false;
    this.haloPoints.renderOrder = 2;
    this.root.add(this.haloPoints);

    const baseGeometry = makeQuadGeometry("segment");
    baseGeometry.instanceCount = linkCount;
    this.baseLinkBuffers = {
      start: addInstancedAttr(
        baseGeometry,
        new Float32Array(linkCount * 2),
        2,
        "aStart",
      ),
      end: addInstancedAttr(
        baseGeometry,
        new Float32Array(linkCount * 2),
        2,
        "aEnd",
      ),
      color: addInstancedAttr(
        baseGeometry,
        new Float32Array(linkCount * 3),
        3,
        "aColor",
      ),
      alpha: addInstancedAttr(
        baseGeometry,
        new Float32Array(linkCount),
        1,
        "aAlpha",
      ),
      width: addInstancedAttr(
        baseGeometry,
        new Float32Array(linkCount),
        1,
        "aWidth",
      ),
      dash: addInstancedAttr(
        baseGeometry,
        new Float32Array(linkCount),
        1,
        "aDash",
      ),
    };
    this.baseLinkMesh = new THREE.Mesh(baseGeometry, this.linkMaterial);
    this.baseLinkMesh.frustumCulled = false;
    this.baseLinkMesh.renderOrder = 1;
    this.root.add(this.baseLinkMesh);

    const arcGeometry = makeQuadGeometry("segment");
    arcGeometry.instanceCount = 0;
    this.arcBuffers = {
      start: addInstancedAttr(
        arcGeometry,
        new Float32Array(arcCapacity * 2),
        2,
        "aStart",
      ),
      end: addInstancedAttr(
        arcGeometry,
        new Float32Array(arcCapacity * 2),
        2,
        "aEnd",
      ),
      color: addInstancedAttr(
        arcGeometry,
        new Float32Array(arcCapacity * 3),
        3,
        "aColor",
      ),
      alpha: addInstancedAttr(
        arcGeometry,
        new Float32Array(arcCapacity),
        1,
        "aAlpha",
      ),
      width: addInstancedAttr(
        arcGeometry,
        new Float32Array(arcCapacity),
        1,
        "aWidth",
      ),
      dash: addInstancedAttr(
        arcGeometry,
        new Float32Array(arcCapacity),
        1,
        "aDash",
      ),
    };
    this.arcMesh = new THREE.Mesh(arcGeometry, this.linkMaterial);
    this.arcMesh.frustumCulled = false;
    this.arcMesh.renderOrder = 4;
    this.root.add(this.arcMesh);

    const sparkGeometry = new THREE.BufferGeometry();
    this.sparkBuffers = {
      position: new THREE.BufferAttribute(
        new Float32Array(SPARK_CAPACITY * 3),
        3,
      ),
      color: new THREE.BufferAttribute(new Float32Array(SPARK_CAPACITY * 3), 3),
      size: new THREE.BufferAttribute(new Float32Array(SPARK_CAPACITY), 1),
      alpha: new THREE.BufferAttribute(new Float32Array(SPARK_CAPACITY), 1),
    };
    for (const [name, attr] of [
      ["position", this.sparkBuffers.position],
      ["aColor", this.sparkBuffers.color],
      ["aSize", this.sparkBuffers.size],
      ["aAlpha", this.sparkBuffers.alpha],
    ] as const) {
      attr.setUsage(THREE.DynamicDrawUsage);
      sparkGeometry.setAttribute(name, attr);
    }
    sparkGeometry.setDrawRange(0, 0);
    this.sparkPoints = new THREE.Points(sparkGeometry, this.sparkMaterial);
    this.sparkPoints.frustumCulled = false;
    this.sparkPoints.renderOrder = 5;
    this.sparkPoints.visible = false;
    this.root.add(this.sparkPoints);
  }

  setCameraUniforms(zoom: number, dpr: number): void {
    this.cameraZoom = zoom;
    const pixel = 1 / Math.max(zoom, 0.0001);
    this.linkMaterial.uniforms.uPixel.value = pixel;
    this.nodeMaterial.uniforms.uPixel.value = pixel;
    this.haloMaterial.uniforms.uPointScale.value = zoom * dpr;
    this.sparkMaterial.uniforms.uDpr.value = dpr;
  }

  /** Gentle halo shimmer while the startup zoom or focus sparks animate. */
  setPulse(time: number, pulse: number): void {
    this.haloMaterial.uniforms.uTime.value = time;
    this.haloMaterial.uniforms.uPulse.value = pulse;
  }

  updateStyles(input: SceneStyleInput): void {
    if (!this.data) return;
    this.styleInput = input;
    this.focusPlan = input.focusPlan;
    this.arcWidthScale = Math.min(
      1.6,
      Math.max(
        0.5,
        (input.style.lineWidth * input.linkWidthMultiplier * 1.35) /
          BASE_LINK_WIDTH,
      ),
    );
    this.applyNodeStyles(input);
    this.applyLinkStyles(input);
    this.writeArcs();
    this.syncPositions();
  }

  private applyNodeStyles(input: SceneStyleInput): void {
    const { style, groups, states } = input;
    const dense = this.nodes.length > 900;
    const mirrorRing = linearFromCss(paletteOf(style).labelActive);
    const nb = this.nodeBuffers;
    const hb = this.haloBuffers;
    for (let i = 0; i < this.nodes.length; i++) {
      const node = this.nodes[i];
      const state: NodeState = states?.nodeStates.get(node.id) ?? "regular";
      const paint = getNodeFillAndBorder(
        node.info,
        state,
        style,
        style.colorMode ?? "type",
        groups,
      );
      const fill = linearFromCss(
        String(paint.fill.toString()).replace(/\s+/g, " "),
      );
      const ring = paint.focusRing
        ? linearFromCss(paint.focusRing.toString())
        : mirrorRing;
      const ringColor: [number, number, number] = [ring[0], ring[1], ring[2]];
      nb.radius.array[i] = node.radius;
      nb.fill.array[i * 3] = fill[0];
      nb.fill.array[i * 3 + 1] = fill[1];
      nb.fill.array[i * 3 + 2] = fill[2];
      nb.alpha.array[i] = fill[3];
      nb.kind.array[i] = paint.dashed ? 1 : 0;
      nb.ringColor.array[i * 3] = ringColor[0];
      nb.ringColor.array[i * 3 + 1] = ringColor[1];
      nb.ringColor.array[i * 3 + 2] = ringColor[2];
      nb.ringAlpha.array[i] = paint.focusRing ? 1 : 0;

      const isTag = node.info.type === "tag";
      const missing = isMissingNode(node.info);
      const glowMultiplier = missing ? 5.6 : isTag ? 7.8 : 6.8;
      hb.color.array[i * 3] = fill[0];
      hb.color.array[i * 3 + 1] = fill[1];
      hb.color.array[i * 3 + 2] = fill[2];
      hb.size.array[i] = node.radius * glowMultiplier;
      let intensity: number;
      if (state === "highlighted") intensity = missing ? 0.42 : 1.05;
      else if (state === "regular")
        intensity = missing ? 0.2 : isTag ? 0.62 : 0.5;
      else intensity = missing ? 0.02 : 0.045;
      if (dense) intensity *= 0.68;
      hb.intensity.array[i] = intensity;
    }
    for (const attr of [
      nb.radius,
      nb.fill,
      nb.alpha,
      nb.kind,
      nb.ringColor,
      nb.ringAlpha,
      hb.color,
      hb.size,
      hb.intensity,
    ]) {
      mark(attr);
    }
  }

  private linkWidthFor(state: LinkState, missing: boolean): number {
    const input = this.styleInput;
    const base = Math.max(
      0,
      (input?.style.lineWidth ?? 0.4) *
        (input?.linkWidthMultiplier ?? 2) *
        1.35,
    );
    const resolved = base > 0 ? base : 0;
    if (state === "highlighted") return resolved * 1.45;
    if (missing) return resolved * 1.05;
    return resolved;
  }

  private applyLinkStyles(input: SceneStyleInput): void {
    const { style, states, focusPlan } = input;
    const dense = this.nodes.length > 900;
    const lb = this.baseLinkBuffers;
    for (let i = 0; i < this.links.length; i++) {
      const link = this.links[i];
      const state: LinkState = states?.linkStates.get(link.key) ?? "regular";
      const sourceNode = endpointNode(this.data!, link, "source");
      const targetNode = endpointNode(this.data!, link, "target");
      const sourceInfo = sourceNode?.info;
      const targetInfo = targetNode?.info;
      let colorCss: string;
      if (state === "highlighted") {
        const sourceState = states?.nodeStates.get(link.sourceId) ?? "regular";
        const targetState = states?.nodeStates.get(link.targetId) ?? "regular";
        colorCss =
          targetState === "highlighted" && sourceState !== "highlighted"
            ? getHighlightedLinkColor(true, style)
            : getHighlightedLinkColor(false, style);
      } else {
        colorCss = getLinkColor(
          state,
          sourceInfo?.type ?? "note",
          targetInfo?.type ?? "note",
          style,
          link.isMissing,
        );
      }
      const parsed = linearFromCss(colorCss);
      let alpha = parsed[3];
      if (link.isMissing && state === "regular") {
        alpha = Math.min(1, alpha * 1.15);
      } else if (state === "highlighted") {
        alpha *= focusPlan.arcKeys.has(link.key) ? 0 : 1;
      } else {
        alpha *= dense ? DENSE_LINK_ALPHA : REGULAR_LINK_ALPHA;
      }
      lb.color.array[i * 3] = parsed[0];
      lb.color.array[i * 3 + 1] = parsed[1];
      lb.color.array[i * 3 + 2] = parsed[2];
      lb.alpha.array[i] = alpha;
      lb.width.array[i] = this.linkWidthFor(state, link.isMissing);
      lb.dash.array[i] = link.isMissing ? 5.0 : 0;
    }
    for (const attr of [lb.color, lb.alpha, lb.width, lb.dash]) mark(attr);
  }

  syncPositions(): void {
    if (!this.data || !this.nodeMesh) return;
    const nb = this.nodeBuffers;
    const hb = this.haloBuffers;
    for (let i = 0; i < this.nodes.length; i++) {
      const node = this.nodes[i];
      nb.center.array[i * 2] = node.x ?? 0;
      nb.center.array[i * 2 + 1] = -(node.y ?? 0);
      hb.position.array[i * 3] = node.x ?? 0;
      hb.position.array[i * 3 + 1] = -(node.y ?? 0);
      hb.position.array[i * 3 + 2] = 0;
    }
    mark(nb.center);
    mark(nb.radius);
    mark(hb.position);

    const lb = this.baseLinkBuffers;
    for (let i = 0; i < this.links.length; i++) {
      const link = this.links[i];
      const source = endpointNode(this.data, link, "source");
      const target = endpointNode(this.data, link, "target");
      if (!source || !target) continue;
      lb.start.array[i * 2] = source.x ?? 0;
      lb.start.array[i * 2 + 1] = -(source.y ?? 0);
      lb.end.array[i * 2] = target.x ?? 0;
      lb.end.array[i * 2 + 1] = -(target.y ?? 0);
    }
    mark(lb.start);
    mark(lb.end);
    this.writeArcs();
  }

  private writeArcs(): void {
    if (!this.data || !this.arcMesh) return;
    const plan = this.focusPlan;
    const capacity = MAX_FOCUS_ARCS * ARC_SEGMENTS * 2;
    this.arcCurves = [];
    this.sparkSpecs = [];
    const arcLinks = plan?.arcs ?? [];
    const perArcSparks = plan?.sparkCountPerArc ?? 0;
    const coreWidth = (plan?.coreWidth ?? 0) * this.arcWidthScale;
    const glowWidth =
      (plan?.glowWidth ?? 0) *
      (plan?.sparkCountPerArc === 1 ? 1.08 : 1) *
      this.arcWidthScale;
    const coreAlpha = plan?.coreAlpha ?? 0;
    const glowAlpha = plan?.glowAlpha ?? 0;
    let idx = 0;

    for (const arc of arcLinks) {
      const source = this.data.byId.get(arc.sourceId);
      const target = this.data.byId.get(arc.targetId);
      if (!source || !target) continue;
      const origin = arc.isBacklink ? target : source;
      const control = arcControlFor(
        { x: source.x ?? 0, y: source.y ?? 0 },
        { x: target.x ?? 0, y: target.y ?? 0 },
        arc.sourceId,
        arc.targetId,
        origin.radius,
        this.cameraZoom,
      );
      const t0 = arc.isBacklink ? 0 : control.startT;
      const t1 = arc.isBacklink ? 1 - control.startT : 1;
      if (t1 - t0 <= 0.02) continue;
      const a = { x: source.x ?? 0, y: source.y ?? 0 };
      const b = { x: target.x ?? 0, y: target.y ?? 0 };
      const c = { x: control.cx, y: control.cy };
      const color = linearFromCss(arc.color);
      const colorRgb: [number, number, number] = [color[0], color[1], color[2]];
      let prev = quadraticPoint(a, c, b, t0);
      for (let seg = 1; seg <= ARC_SEGMENTS; seg++) {
        const u = seg / ARC_SEGMENTS;
        const t = t0 + (t1 - t0) * u;
        const next = quadraticPoint(a, c, b, t);
        const ramp = arc.isBacklink
          ? Math.min(1, (1 - u) / 0.14)
          : Math.min(1, u / 0.14);
        const passes: Array<[number, number]> = [
          [coreWidth, coreAlpha * ramp],
          [glowWidth, glowAlpha * ramp],
        ];
        for (const [width, alpha] of passes) {
          if (idx >= capacity) break;
          const p2 = idx * 2;
          const o3 = idx * 3;
          this.arcBuffers.start.array[p2] = prev.x;
          this.arcBuffers.start.array[p2 + 1] = -prev.y;
          this.arcBuffers.end.array[p2] = next.x;
          this.arcBuffers.end.array[p2 + 1] = -next.y;
          this.arcBuffers.color.array[o3] = colorRgb[0];
          this.arcBuffers.color.array[o3 + 1] = colorRgb[1];
          this.arcBuffers.color.array[o3 + 2] = colorRgb[2];
          this.arcBuffers.alpha.array[idx] = alpha;
          this.arcBuffers.width.array[idx] = width;
          this.arcBuffers.dash.array[idx] = 0;
          idx++;
        }
        prev = next;
      }
      const curveIndex = this.arcCurves.length;
      this.arcCurves.push({
        ax: a.x,
        ay: a.y,
        cx: c.x,
        cy: c.y,
        bx: b.x,
        by: b.y,
        t0,
        t1,
        isBacklink: arc.isBacklink,
        color: colorRgb,
      });
      for (let s = 0; s < perArcSparks; s++) {
        if (this.sparkSpecs.length >= SPARK_CAPACITY) break;
        this.sparkSpecs.push({
          arcIndex: curveIndex,
          phase: s / Math.max(1, perArcSparks) + ((curveIndex * 7) % 11) * 0.07,
          speed: 0.72 + ((curveIndex * 13) % 5) * 0.08,
          t0,
          t1,
          alpha: 1,
          size: perArcSparks === 1 ? 7.6 : 9.2,
        });
      }
    }

    (this.arcMesh.geometry as THREE.InstancedBufferGeometry).instanceCount =
      idx;
    for (const attr of [
      this.arcBuffers.start,
      this.arcBuffers.end,
      this.arcBuffers.color,
      this.arcBuffers.alpha,
      this.arcBuffers.width,
      this.arcBuffers.dash,
    ]) {
      mark(attr);
    }
    this.writeSparkStatic();
  }

  private writeSparkStatic(): void {
    const count = Math.min(this.sparkSpecs.length, SPARK_CAPACITY);
    this.sparkCount = count;
    this.sparkPoints?.geometry.setDrawRange(0, count);
    const sb = this.sparkBuffers;
    for (let i = 0; i < count; i++) {
      const spec = this.sparkSpecs[i];
      const curve = this.arcCurves[spec.arcIndex];
      if (!curve) continue;
      const o = i * 3;
      sb.color.array[o] = Math.min(1, curve.color[0] * 1.9 + 0.16);
      sb.color.array[o + 1] = Math.min(1, curve.color[1] * 1.9 + 0.16);
      sb.color.array[o + 2] = Math.min(1, curve.color[2] * 1.9 + 0.16);
      sb.size.array[i] = spec.size;
      sb.alpha.array[i] = spec.alpha;
    }
    mark(sb.color);
    mark(sb.size);
    mark(sb.alpha);
  }

  /** Advances spark positions; returns whether spark animation should run. */
  updateSparks(
    time: number,
    direction: "forward" | "off" | "reverse",
    reducedMotion: boolean,
  ): boolean {
    if (!this.sparkPoints) return false;
    const active =
      this.sparkCount > 0 &&
      this.sparkSpecs.length > 0 &&
      direction !== "off" &&
      !reducedMotion;
    this.sparkPoints.visible = active;
    if (!active) return false;
    const pos = this.sparkBuffers.position.array;
    const alpha = this.sparkBuffers.alpha.array;
    for (let i = 0; i < this.sparkCount; i++) {
      const spec = this.sparkSpecs[i];
      const curve = this.arcCurves[spec.arcIndex];
      if (!curve) continue;
      const progress = (time * 0.45 * spec.speed + spec.phase) % 1;
      const t =
        direction === "reverse"
          ? spec.t1 - progress * (spec.t1 - spec.t0)
          : spec.t0 + progress * (spec.t1 - spec.t0);
      const u = 1 - t;
      pos[i * 3] = u * u * curve.ax + 2 * u * t * curve.cx + t * t * curve.bx;
      pos[i * 3 + 1] = -(
        u * u * curve.ay +
        2 * u * t * curve.cy +
        t * t * curve.by
      );
      pos[i * 3 + 2] = 0;
      const fade = Math.min(1, progress * 5) * Math.min(1, (1 - progress) * 6);
      alpha[i] = spec.alpha * fade;
    }
    mark(this.sparkBuffers.position);
    mark(this.sparkBuffers.alpha);
    return true;
  }

  setSparksHidden(): void {
    if (this.sparkPoints) this.sparkPoints.visible = false;
  }

  /** Number of spark particles currently configured (0 at rest). */
  sparkCountForTests(): number {
    return this.sparkCount;
  }

  /** Number of sampled focus arcs currently configured. */
  arcCountForTests(): number {
    return this.focusPlan?.arcs.length ?? 0;
  }

  /** Number of base links hidden because an arc replaces them. */
  hiddenLinkCount(): number {
    return this.focusPlan?.arcKeys.size ?? 0;
  }

  private cameraZoom = 1;

  /** Focused arc authorization data for tests. */
  focusPlanInfo(): FocusArcPlan | null {
    return this.focusPlan;
  }

  dispose(): void {
    this.clearObjects();
    this.linkMaterial.dispose();
    this.nodeMaterial.dispose();
    this.haloMaterial.dispose();
    this.sparkMaterial.dispose();
  }
}
