/**
 * Canvas2D + d3-force 2D graph engine (spec 221). Deterministic warmup,
 * constant screen-space nodes, camera pan/zoom/tween, focus arcs and
 * particles, pointer input with capture, ResizeObserver tracking, theme
 * repaints, PNG export and complete dispose.
 */
import type { GroupRule } from "../protocol";
import type { VisibleGraph } from "./graph-view-model";
import type {
  Forces,
  GraphStates,
  Labels,
  LinkAnimation,
  ResolvedStyle,
} from "./types";
import type { GraphLabelMode } from "../../../../shared/messageTypes";
import {
  Graph2DCamera,
  clampCameraZoom,
  computeFitCamera,
  prefersReducedMotion2D,
  graphToScreen,
  type CameraBounds,
  type CameraViewport,
  type Graph2DCameraState,
} from "./graph-2d-camera";
import {
  buildGraph2DData,
  graph2DNodeRadius,
  graph2DScreenRadius,
  hasDepthNodes,
  type Graph2DData,
  type Graph2DNode,
  type NodePositionCacheEntry,
} from "./graph-2d-data";
import { nodeTypeSizeScale } from "./graph-node-size";
import {
  createGraph2DSimulation,
  SIMULATION_SEED,
  type Graph2DSimulationHandle,
} from "./graph-2d-simulation";
import {
  arcStateFromGraphStates,
  planFocusArcs,
  type FocusArcPlan,
} from "./graph-2d-focus";
import { Graph2DLabelLayer } from "./graph-2d-labels";
import {
  clearGraph2DCanvas,
  drawGraph2DScene,
  focusSparkCount,
} from "./graph-2d-render";
import { getCSSVar, getDefaultStyle } from "./defaults";
import type {
  Graph2DEngine,
  Graph2DEngineOptions,
  Graph2DLabelOptions,
} from "./graph-2d-engine-contract";

interface DragState {
  pointerId: number;
  mode: "node" | "pan";
  node: Graph2DNode | null;
  startClientX: number;
  startClientY: number;
  startCamX: number;
  startCamY: number;
  startNodeX: number;
  startNodeY: number;
  moved: boolean;
}

const STARTUP_ZOOM_BOOST = 1.5;
const STARTUP_ZOOM_MS = 500;

export class Graph2DCanvasEngine implements Graph2DEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly labels: Graph2DLabelLayer;
  private readonly camera: Graph2DCamera;
  private readonly resizeObserver: ResizeObserver | null;

  private data: Graph2DData | null = null;
  private sim: Graph2DSimulationHandle | null = null;
  private graphStates: GraphStates | null = null;
  private focusPlan: FocusArcPlan | null = null;
  private style: ResolvedStyle = getDefaultStyle();
  private groups: GroupRule[] = [];
  private forces: Forces = {
    collide: 1,
    repel: 10,
    link: 30,
    velocityDecay: 0.4,
  };
  private labelMode: GraphLabelMode = "zoom";
  private labelsProp: Labels = { fade: 0 };
  private nodeFontSizeMultiplier = 1;
  private nodeSizeMultiplier = 2;
  private linkWidthMultiplier = 2;
  private animateLinks: LinkAnimation = "forward";
  private maxFitZoom: number | null = null;

  private hoverId: string | null = null;
  private pointerHoverId: string | null = null;
  private lastEmittedHover: string | null = null;
  private keyboardFocusId: string | null = null;
  private drag: DragState | null = null;
  private fittedOnce = false;

  private width = 1;
  private height = 1;
  private dpr = 1;
  private raf: number | null = null;
  private inFrame = false;
  private labelsDirty = true;
  private time = 0;
  private lastFrameTime = performance.now();
  private disposed = false;

  constructor(private readonly opts: Graph2DEngineOptions) {
    this.canvas = opts.canvas;
    this.ctx = opts.canvas.getContext("2d");
    this.labels = new Graph2DLabelLayer(opts.labelCanvas, opts.tooltip);
    this.camera = new Graph2DCamera((state) => this.onCameraChange(state));
    this.bindEvents();
    this.resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => this.resize())
        : null;
    if (this.resizeObserver) {
      this.resizeObserver.observe(opts.container);
    } else if (typeof window !== "undefined") {
      window.addEventListener("resize", this.onWindowResize);
    }
    this.resize();
  }

  private get viewport(): CameraViewport {
    return { width: this.width, height: this.height };
  }

  private get background(): string {
    return this.style.background || getCSSVar("--graph-bg");
  }

  private readonly onWindowResize = (): void => {
    this.resize();
  };

  private bindEvents(): void {
    const canvas = this.canvas;
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerCancel);
    canvas.addEventListener("pointerleave", this.onPointerLeave);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
  }

  private resize(): void {
    if (this.disposed) return;
    const rect = this.opts.container.getBoundingClientRect();
    const width = Math.max(
      1,
      Math.round(rect.width || this.opts.container.clientWidth || 1),
    );
    const height = Math.max(
      1,
      Math.round(rect.height || this.opts.container.clientHeight || 1),
    );
    this.width = width;
    this.height = height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.max(1, Math.round(width * this.dpr));
    const pixelHeight = Math.max(1, Math.round(height * this.dpr));
    if (this.canvas.width !== pixelWidth) this.canvas.width = pixelWidth;
    if (this.canvas.height !== pixelHeight) this.canvas.height = pixelHeight;
    this.labels.resize(width, height, this.dpr);
    this.labelsDirty = true;
    this.requestRender();
  }

  private onCameraChange(state: Graph2DCameraState): void {
    this.opts.onZoom(Math.round(state.zoom * 100));
    this.labelsDirty = true;
    this.requestRender();
  }

  private requestRender(): void {
    if (this.disposed) return;
    this.labelsDirty = true;
    if (this.raf !== null || this.inFrame) return;
    this.raf = requestAnimationFrame((now) => this.frame(now));
  }

  private frame(now: number): void {
    this.raf = null;
    if (this.disposed) return;
    this.inFrame = true;
    const dt = Math.min(64, Math.max(0, now - this.lastFrameTime));
    this.lastFrameTime = now;
    this.time += dt / 1000;
    let cameraAnimating = false;
    if (this.camera.isAnimating()) {
      cameraAnimating = this.camera.step(now);
    }
    const reducedMotion = prefersReducedMotion2D();
    const sparksActive = this.activeSparks(reducedMotion);
    this.renderNow(reducedMotion);
    this.inFrame = false;
    if (cameraAnimating || sparksActive) {
      this.raf = requestAnimationFrame((t) => this.frame(t));
    }
  }

  private activeSparks(reducedMotion: boolean): boolean {
    return (
      !reducedMotion &&
      this.animateLinks !== "off" &&
      (this.focusPlan?.arcs.length ?? 0) > 0
    );
  }

  private renderNow(reducedMotion = prefersReducedMotion2D()): void {
    const data = this.data;
    if (this.ctx) {
      if (data) {
        drawGraph2DScene(this.ctx, {
          data,
          states: this.graphStates,
          style: this.style,
          groups: this.groups,
          camera: this.camera.state,
          viewport: this.viewport,
          dpr: this.dpr,
          focusPlan: this.focusPlan,
          linkWidthMultiplier: this.linkWidthMultiplier,
          animation: this.animateLinks,
          reducedMotion,
          time: this.time,
          background: this.background,
        });
      } else {
        clearGraph2DCanvas(this.ctx, this.viewport, this.dpr, this.background);
      }
    }
    if (!this.labelsDirty) return;
    if (data) {
      this.labels.draw({
        nodes: data.nodes,
        states: this.graphStates,
        style: this.style,
        camera: this.camera.state,
        viewport: this.viewport,
        dpr: this.dpr,
        labelMode: this.labelMode,
        labels: this.labelsProp,
        nodeFontSizeMultiplier: this.nodeFontSizeMultiplier,
        keyboardFocusId: this.keyboardFocusId,
      });
    } else {
      this.labels.clear(this.viewport, this.dpr);
    }
    this.labelsDirty = false;
  }

  private updateFocusPlan(): void {
    if (!this.data) {
      this.focusPlan = null;
      return;
    }
    const { nodeStates, linkStates } = arcStateFromGraphStates(
      this.graphStates,
    );
    this.focusPlan = planFocusArcs(
      this.data.links,
      linkStates,
      nodeStates,
      this.style,
    );
  }

  private applySceneChange(): void {
    this.updateFocusPlan();
    this.labelsDirty = true;
    this.requestRender();
  }

  // ── Props from graph-canvas.ts ────────────────────────────────────────────
  setVisibleGraph(visibleGraph: VisibleGraph | null): void {
    const positions = new Map<string, NodePositionCacheEntry>();
    for (const node of this.data?.nodes ?? []) {
      if (Number.isFinite(node.x) && Number.isFinite(node.y)) {
        positions.set(node.id, {
          x: node.x ?? 0,
          y: node.y ?? 0,
          vx: node.vx,
          vy: node.vy,
          fx: node.fx,
          fy: node.fy,
        });
      }
    }
    this.sim?.stop();
    this.sim?.simulation.on("tick", null);
    const data = buildGraph2DData(
      visibleGraph ?? { nodeInfo: {}, nodes: [], links: [] },
      { nodeSizeMultiplier: this.nodeSizeMultiplier, positions },
    );
    this.data = data;
    const depthMode = hasDepthNodes(data);
    if (data.nodes.length > 0) {
      const depthOf = (id: string): number | undefined => {
        const depth = data.byId.get(id)?.info.properties.depth;
        return typeof depth === "number" ? depth : undefined;
      };
      this.sim = createGraph2DSimulation(data, {
        forces: this.forces,
        ...(depthMode ? { depthOf } : {}),
        seed: SIMULATION_SEED,
      });
      this.sim.simulation.on("tick", () => {
        if (this.disposed) return;
        this.labelsDirty = true;
        this.requestRender();
      });
    } else {
      this.sim = null;
    }
    this.applySceneChange();
    if (!this.fittedOnce && data.nodes.length > 0) {
      this.fittedOnce = true;
      const fit = this.computeFitTarget();
      if (fit && !prefersReducedMotion2D()) {
        this.camera.snapTo({
          ...fit,
          zoom: clampCameraZoom(fit.zoom * STARTUP_ZOOM_BOOST),
        });
        this.camera.flyTo(fit, STARTUP_ZOOM_MS);
      } else {
        this.zoomToFit(0);
      }
    }
    this.requestRender();
  }

  setStates(states: GraphStates | null): void {
    this.graphStates = states;
    this.applySceneChange();
  }

  setStyle(style: ResolvedStyle, groups?: GroupRule[]): void {
    this.style = style;
    this.groups = [...(groups ?? style.groups ?? [])];
    this.applySceneChange();
  }

  setForces(forces: Forces): void {
    this.forces = { ...forces };
    this.sim?.updateForces(this.forces);
  }

  setLabelOptions(options: Graph2DLabelOptions): void {
    this.labelMode = options.labelMode;
    this.labelsProp = options.labels;
    this.nodeFontSizeMultiplier = options.nodeFontSizeMultiplier;
    this.labelsDirty = true;
    this.requestRender();
  }

  setNodeSizeMultiplier(multiplier: number): void {
    if (multiplier === this.nodeSizeMultiplier) return;
    this.nodeSizeMultiplier = multiplier;
    for (const node of this.data?.nodes ?? []) {
      node.radius = graph2DNodeRadius(
        node.degree,
        multiplier,
        nodeTypeSizeScale(node.info),
      );
    }
    this.requestRender();
  }

  setLinkWidthMultiplier(multiplier: number): void {
    if (multiplier === this.linkWidthMultiplier) return;
    this.linkWidthMultiplier = multiplier;
    this.requestRender();
  }

  setAnimateLinks(animation: LinkAnimation): void {
    this.animateLinks = animation;
    this.requestRender();
  }

  setMaxFitZoom(maxFitZoom: number | null): void {
    this.maxFitZoom = maxFitZoom;
  }

  setHoverNode(id: string | null): void {
    if (this.hoverId === id) return;
    this.hoverId = id;
    if (!id) {
      if (this.pointerHoverId === null) this.labels.hideTooltip();
      return;
    }
    if (id !== this.pointerHoverId) {
      const node = this.data?.byId.get(id);
      if (node) {
        const screen = graphToScreen(
          this.camera.state,
          { x: node.x ?? 0, y: node.y ?? 0 },
          this.viewport,
        );
        const rect = this.opts.container.getBoundingClientRect();
        this.labels.showTooltip(
          node.info,
          rect.left + screen.x + 12,
          rect.top + screen.y + 12,
        );
      }
    }
  }

  setKeyboardFocus(id: string | null): void {
    this.keyboardFocusId = id;
    this.labelsDirty = true;
    this.requestRender();
  }

  // ── Canvas API from graph-canvas.ts ───────────────────────────────────────
  centerOnNode(
    nodeId: string,
    zoom?: number,
    duration = 300,
    _neighborIds?: string[],
  ): void {
    const node = this.data?.byId.get(nodeId);
    if (!node) return;
    this.camera.flyTo(
      {
        x: node.x ?? 0,
        y: node.y ?? 0,
        zoom: zoom ?? this.camera.state.zoom,
      },
      duration,
    );
    this.requestRender();
  }

  centerOnPoint(x: number, y: number, duration = 120): void {
    this.camera.flyTo({ x, y, zoom: this.camera.state.zoom }, duration);
    this.requestRender();
  }

  keyboardNodes(): Array<{ id: string; x: number; y: number }> {
    return (this.data?.nodes ?? []).map((node) => ({
      id: node.id,
      x: node.x ?? 0,
      y: node.y ?? 0,
    }));
  }

  visibleNodeIds(): Set<string> {
    return new Set(this.data?.byId.keys() ?? []);
  }

  nodeScreenPosition(nodeId: string): { x: number; y: number } | null {
    const node = this.data?.byId.get(nodeId);
    if (!node) return null;
    return graphToScreen(
      this.camera.state,
      { x: node.x ?? 0, y: node.y ?? 0 },
      this.viewport,
    );
  }

  private computeFitTarget(): Graph2DCameraState | null {
    const nodes = this.data?.nodes ?? [];
    if (nodes.length === 0) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const node of nodes) {
      const x = node.x ?? 0;
      const y = node.y ?? 0;
      minX = Math.min(minX, x - node.radius);
      minY = Math.min(minY, y - node.radius);
      maxX = Math.max(maxX, x + node.radius);
      maxY = Math.max(maxY, y + node.radius);
    }
    if (!Number.isFinite(minX)) return null;
    const bounds: CameraBounds = { minX, minY, maxX, maxY };
    const padding = {
      x: Math.min(96, this.width * 0.1),
      y: Math.min(92, this.height * 0.14),
    };
    return computeFitCamera(bounds, this.viewport, padding, this.maxFitZoom);
  }

  zoomToFit(duration = 500): void {
    const target = this.computeFitTarget();
    if (!target) return;
    this.camera.flyTo(target, duration);
    this.requestRender();
  }

  resetView(duration = 500): void {
    this.zoomToFit(duration);
  }

  zoom(zoom: number, duration = 300): void {
    this.camera.flyTo(
      { x: this.camera.state.x, y: this.camera.state.y, zoom },
      duration,
    );
    this.requestRender();
  }

  zoomBy(factor: number, duration = 300): void {
    this.camera.zoomBy(factor, duration);
    this.requestRender();
  }

  zoomPercent(): number {
    return Math.round(this.camera.state.zoom * 100);
  }

  exportImage(): string | null {
    if (!this.data) return null;
    if (this.canvas.width === 0 || this.canvas.height === 0) return null;
    this.labelsDirty = true;
    this.renderNow();
    const out = document.createElement("canvas");
    out.width = this.canvas.width;
    out.height = this.canvas.height;
    const ctx = out.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = this.background;
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(this.canvas, 0, 0);
    ctx.drawImage(this.opts.labelCanvas, 0, 0, out.width, out.height);
    return out.toDataURL("image/png");
  }

  // ── Pointer input ─────────────────────────────────────────────────────────
  private localPoint(
    clientX: number,
    clientY: number,
  ): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  private pickNode(clientX: number, clientY: number): Graph2DNode | null {
    if (!this.data) return null;
    const local = this.localPoint(clientX, clientY);
    let best: Graph2DNode | null = null;
    let bestScore = Infinity;
    for (const node of this.data.nodes) {
      const screen = graphToScreen(
        this.camera.state,
        { x: node.x ?? 0, y: node.y ?? 0 },
        this.viewport,
      );
      if (
        screen.x < -40 ||
        screen.x > this.width + 40 ||
        screen.y < -40 ||
        screen.y > this.height + 40
      ) {
        continue;
      }
      const radiusPx = graph2DScreenRadius(node);
      const distance = Math.hypot(screen.x - local.x, screen.y - local.y);
      if (distance <= Math.max(radiusPx + 6, 9)) {
        const score = distance - radiusPx;
        if (score < bestScore) {
          bestScore = score;
          best = node;
        }
      }
    }
    return best;
  }

  private emitHover(id: string | null): void {
    if (this.lastEmittedHover === id) return;
    this.lastEmittedHover = id;
    this.opts.onHover(id);
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    this.opts.container.focus({ preventScroll: true });
    this.camera.cancel();
    const hit = this.pickNode(event.clientX, event.clientY);
    this.drag = {
      pointerId: event.pointerId,
      mode: hit ? "node" : "pan",
      node: hit,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startCamX: this.camera.state.x,
      startCamY: this.camera.state.y,
      startNodeX: hit?.x ?? 0,
      startNodeY: hit?.y ?? 0,
      moved: false,
    };
    if (hit) {
      hit.fx = hit.x ?? 0;
      hit.fy = hit.y ?? 0;
      this.sim?.reheat(0.35, 0.12);
      this.labelsDirty = true;
      this.requestRender();
    }
    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture can fail for synthetic events.
    }
    this.canvas.style.cursor = "grabbing";
    event.preventDefault();
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (this.drag) {
      const drag = this.drag;
      const dx = event.clientX - drag.startClientX;
      const dy = event.clientY - drag.startClientY;
      if (!drag.moved && Math.hypot(dx, dy) > 4) drag.moved = true;
      if (drag.mode === "node" && drag.node) {
        const nx = drag.startNodeX + dx / this.camera.state.zoom;
        const ny = drag.startNodeY + dy / this.camera.state.zoom;
        drag.node.x = nx;
        drag.node.y = ny;
        drag.node.fx = nx;
        drag.node.fy = ny;
        this.labelsDirty = true;
        this.requestRender();
      } else if (drag.mode === "pan") {
        this.camera.setState({
          x: drag.startCamX - dx / this.camera.state.zoom,
          y: drag.startCamY - dy / this.camera.state.zoom,
          zoom: this.camera.state.zoom,
        });
      }
      return;
    }
    const hit = this.pickNode(event.clientX, event.clientY);
    this.canvas.style.cursor = hit ? "pointer" : "grab";
    if (hit) {
      this.pointerHoverId = hit.id;
      this.labels.showTooltip(hit.info, event.clientX, event.clientY);
      this.emitHover(hit.id);
    } else {
      this.pointerHoverId = null;
      this.labels.hideTooltip();
      this.emitHover(null);
    }
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    this.canvas.style.cursor = "grab";
    try {
      this.canvas.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture may already be gone.
    }
    if (drag.mode === "node" && drag.node) {
      this.sim?.release();
      if (!drag.moved) {
        drag.node.fx = undefined;
        drag.node.fy = undefined;
        this.opts.onNodeClick({
          nodeId: drag.node.id,
          append: event.shiftKey,
        });
      }
    } else if (!drag.moved) {
      this.opts.onBackgroundClick({ append: event.shiftKey });
    }
    this.labelsDirty = true;
    this.requestRender();
  };

  private readonly onPointerCancel = (_event: PointerEvent): void => {
    const drag = this.drag;
    if (drag?.mode === "node") this.sim?.release();
    if (drag) {
      try {
        this.canvas.releasePointerCapture(drag.pointerId);
      } catch {
        // Pointer capture may already be gone.
      }
    }
    this.drag = null;
    this.canvas.style.cursor = "grab";
  };

  private readonly onPointerLeave = (): void => {
    if (this.drag) return;
    this.pointerHoverId = null;
    this.labels.hideTooltip();
    this.emitHover(null);
  };

  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    const local = this.localPoint(event.clientX, event.clientY);
    const factor = Math.exp(-event.deltaY * 0.0014);
    this.camera.zoomAtScreen(local, this.viewport, factor);
    this.requestRender();
  };

  // ── Reactivity for tests / shell sync ─────────────────────────────────────
  sparkCount(): number {
    return focusSparkCount(
      this.focusPlan,
      this.animateLinks,
      prefersReducedMotion2D(),
    );
  }

  arcCount(): number {
    return this.focusPlan?.arcs.length ?? 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.raf !== null) cancelAnimationFrame(this.raf);
    this.raf = null;
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
    } else if (typeof window !== "undefined") {
      window.removeEventListener("resize", this.onWindowResize);
    }
    const canvas = this.canvas;
    canvas.removeEventListener("pointerdown", this.onPointerDown);
    canvas.removeEventListener("pointermove", this.onPointerMove);
    canvas.removeEventListener("pointerup", this.onPointerUp);
    canvas.removeEventListener("pointercancel", this.onPointerCancel);
    canvas.removeEventListener("pointerleave", this.onPointerLeave);
    canvas.removeEventListener("wheel", this.onWheel);
    if (this.drag) {
      try {
        canvas.releasePointerCapture(this.drag.pointerId);
      } catch {
        // Pointer capture may already be gone.
      }
      this.drag = null;
    }
    this.sim?.stop();
    this.sim?.simulation.on("tick", null);
    this.sim = null;
    this.data = null;
    this.focusPlan = null;
    this.graphStates = null;
    this.labels.hideTooltip();
    this.labels.clear(this.viewport, this.dpr);
    if (this.ctx) {
      clearGraph2DCanvas(this.ctx, this.viewport, this.dpr, this.background);
    }
  }
}

export function createGraph2DCanvasEngine(
  options: Graph2DEngineOptions,
): Graph2DEngine {
  return new Graph2DCanvasEngine(options);
}
