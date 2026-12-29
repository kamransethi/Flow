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
  prefersReducedMotion2D,
  graphToScreen,
  type CameraViewport,
  type Graph2DCameraState,
} from "./graph-2d-camera";
import { computeBloomLayout } from "./graph-2d-bloom";
import { BloomEntranceRunner } from "./graph-2d-entrance";
import { fitCameraForNodes, focusFrameCamera } from "./graph-2d-framing";
import { Graph2DInputController } from "./graph-2d-input";
import {
  captureNodeHomes,
  Graph2DLiveDrag,
  restoreCachedHomes,
} from "./graph-2d-live-drag";
import {
  buildGraph2DData,
  graph2DNodeRadius,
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

const STARTUP_ZOOM_BOOST = 1.5;
const STARTUP_ZOOM_MS = 500;

export class Graph2DCanvasEngine implements Graph2DEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly labels: Graph2DLabelLayer;
  private readonly camera: Graph2DCamera;
  private readonly entrance = new BloomEntranceRunner();
  private readonly liveDrag = new Graph2DLiveDrag();
  private readonly input: Graph2DInputController;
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
  private reducedMotionSetting = false;
  private maxFitZoom: number | null = null;

  private hoverId: string | null = null;
  private pointerHoverId: string | null = null;
  private lastEmittedHover: string | null = null;
  private keyboardFocusId: string | null = null;
  private fittedOnce = false;
  private homesOutdated = false;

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
    this.camera = new Graph2DCamera(
      (state) => this.onCameraChange(state),
      () => this.isReducedMotion(),
    );
    this.input = new Graph2DInputController({
      canvas: this.canvas,
      container: opts.container,
      getData: () => this.data,
      getCameraState: () => this.camera.state,
      getViewport: () => this.viewport,
      setCameraState: (next) => this.camera.setState(next),
      cancelCamera: () => this.camera.cancel(),
      settleEntranceForGesture: () => this.settleEntranceForGesture(),
      isReducedMotion: () => this.isReducedMotion(),
      requestRender: () => this.requestRender(),
      markLabelsDirty: () => {
        this.labelsDirty = true;
      },
      showTooltip: (info, x, y) => this.labels.showTooltip(info, x, y),
      hideTooltip: () => this.labels.hideTooltip(),
      setPointerHover: (id) => {
        this.pointerHoverId = id;
      },
      emitHover: (id) => this.emitHover(id),
      onNodeClick: (detail) => this.opts.onNodeClick(detail),
      onBackgroundClick: (detail) => this.opts.onBackgroundClick(detail),
      beginNodeDrag: (node) => this.beginNodeDrag(node),
      moveNodeDrag: (node, x, y) => this.moveNodeDrag(node, x, y),
      endNodeDrag: (node) => this.endNodeDrag(node),
      zoomAtScreen: (local, factor) =>
        this.camera.zoomAtScreen(local, this.viewport, factor),
    });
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

  private isReducedMotion(): boolean {
    return this.reducedMotionSetting || prefersReducedMotion2D();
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
    let entranceActive = false;
    if (this.entrance.isActive) {
      entranceActive = this.entrance.step(this.data?.nodes ?? [], now);
      if (!entranceActive) {
        const plan = this.entrance.plan;
        if (plan) this.camera.snapTo(plan.endCamera);
      }
      this.labelsDirty = true;
    }
    let liveDragActive = false;
    if (this.liveDrag.isActive) {
      liveDragActive = this.liveDrag.step(now);
      this.labelsDirty = true;
    }
    const reducedMotion = this.isReducedMotion();
    const sparksActive = this.activeSparks(reducedMotion);
    this.renderNow(reducedMotion);
    this.inFrame = false;
    if (
      cameraAnimating ||
      sparksActive ||
      entranceActive ||
      liveDragActive ||
      this.inputDragInProgress()
    ) {
      this.raf = requestAnimationFrame((t) => this.frame(t));
    }
  }

  private inputDragInProgress(): boolean {
    return this.liveDrag.draggingNode !== null;
  }

  private activeSparks(reducedMotion: boolean): boolean {
    return (
      !reducedMotion &&
      this.animateLinks !== "off" &&
      (this.focusPlan?.arcs.length ?? 0) > 0
    );
  }

  private renderNow(reducedMotion = this.isReducedMotion()): void {
    const data = this.data;
    const entrance = this.entrance.state;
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
          entrance,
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
        hoverId: this.pointerHoverId ?? this.hoverId,
        entrance,
        fitZoom: this.computeFitTarget()?.zoom ?? this.camera.state.zoom,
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

  private startBloomEntrance(now = performance.now()): void {
    const data = this.data;
    if (!data || data.nodes.length === 0) return;
    const fit = this.computeFitTarget();
    if (!fit) return;
    if (this.isReducedMotion()) {
      this.entrance.reset();
      this.camera.snapTo(fit);
      this.labelsDirty = true;
      this.requestRender();
      return;
    }
    const layout = computeBloomLayout(data.nodes, SIMULATION_SEED);
    const plan = this.entrance.start(data.nodes, layout, fit, now);
    this.camera.snapTo(plan.startCamera);
    this.camera.flyTo(plan.endCamera, plan.cameraMs, now, plan.cameraDelay);
    this.labelsDirty = true;
    this.requestRender();
  }

  private finishEntrance(snapCamera = true): void {
    if (!this.entrance.isActive) return;
    const plan = this.entrance.plan;
    this.entrance.finish(this.data?.nodes ?? []);
    if (snapCamera && plan) this.camera.snapTo(plan.endCamera);
    this.labelsDirty = true;
    this.requestRender();
  }

  private settleEntranceForGesture(): void {
    if (this.entrance.isActive) this.finishEntrance(true);
  }

  private isBloomLayout(): boolean {
    return this.sim?.layout === "bloom";
  }

  private beginNodeDrag(node: Graph2DNode): void {
    if (this.isBloomLayout()) {
      this.liveDrag.begin(node);
      return;
    }
    node.fx = node.x ?? 0;
    node.fy = node.y ?? 0;
    if (!this.isReducedMotion()) this.sim?.reheat(0.35, 0.12);
  }

  private moveNodeDrag(node: Graph2DNode, x: number, y: number): void {
    if (this.isBloomLayout()) {
      this.liveDrag.move(node, x, y);
      return;
    }
    node.x = x;
    node.y = y;
    node.fx = x;
    node.fy = y;
  }

  private endNodeDrag(node: Graph2DNode): void {
    if (this.isBloomLayout()) {
      if (this.isReducedMotion()) {
        this.liveDrag.end(node);
        this.liveDrag.settleImmediately();
      } else {
        this.liveDrag.end(node);
      }
      return;
    }
    if (this.isReducedMotion()) {
      this.sim?.simulation.alpha(0).alphaTarget(0).stop();
      node.vx = 0;
      node.vy = 0;
    } else {
      this.sim?.release();
    }
  }

  private capturePositions(): Map<string, NodePositionCacheEntry> {
    const positions = new Map<string, NodePositionCacheEntry>();
    const refreshHomes = this.homesOutdated && !this.entrance.isActive;
    for (const node of this.data?.nodes ?? []) {
      if (Number.isFinite(node.x) && Number.isFinite(node.y)) {
        positions.set(node.id, {
          x: node.x ?? 0,
          y: node.y ?? 0,
          vx: node.vx,
          vy: node.vy,
          fx: node.fx,
          fy: node.fy,
          homeX: refreshHomes ? node.x : node.homeX,
          homeY: refreshHomes ? node.y : node.homeY,
        });
      }
    }
    if (refreshHomes) this.homesOutdated = false;
    return positions;
  }

  // ── Props from graph-canvas.ts ────────────────────────────────────────────
  setVisibleGraph(visibleGraph: VisibleGraph | null): void {
    const needsFreshHomes = this.homesOutdated;
    if (this.entrance.isActive) {
      this.entrance.finish(this.data?.nodes ?? []);
      this.camera.cancel();
    }
    this.entrance.reset();
    this.liveDrag.cancel(false);
    const positions = this.capturePositions();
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
      const sim = createGraph2DSimulation(data, {
        forces: this.forces,
        ...(depthMode ? { depthOf } : {}),
        seed: SIMULATION_SEED,
      });
      this.sim = sim;
      if (!depthMode) restoreCachedHomes(data.nodes);
      else captureNodeHomes(data.nodes);
      if (needsFreshHomes) {
        if (!depthMode) captureNodeHomes(data.nodes);
        this.homesOutdated = false;
      }
      sim.simulation.on("tick", () => {
        if (this.disposed) return;
        if (sim.layout === "bloom" && !this.entrance.isActive) {
          captureNodeHomes(data.nodes);
          this.homesOutdated = false;
        }
        this.labelsDirty = true;
        this.requestRender();
      });
    } else {
      this.sim = null;
      if (needsFreshHomes) this.homesOutdated = false;
    }
    this.liveDrag.configure(data);
    this.applySceneChange();
    if (!this.fittedOnce && data.nodes.length > 0) {
      this.fittedOnce = true;
      if (depthMode) {
        const fit = this.computeFitTarget();
        if (fit && !this.isReducedMotion()) {
          this.camera.snapTo({
            ...fit,
            zoom: clampCameraZoom(fit.zoom * STARTUP_ZOOM_BOOST),
          });
          this.camera.flyTo(fit, STARTUP_ZOOM_MS);
        } else {
          this.zoomToFit(0);
        }
      } else {
        this.startBloomEntrance();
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
    if (this.sim?.layout === "bloom") this.homesOutdated = true;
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

  setReducedMotion(enabled: boolean): void {
    if (enabled === this.reducedMotionSetting) return;
    this.reducedMotionSetting = enabled;
    if (enabled) {
      this.finishEntrance(true);
      this.camera.finish();
      if (this.liveDrag.isActive) this.liveDrag.settleImmediately();
    }
    this.requestRender();
  }

  setMaxFitZoom(maxFitZoom: number | null): void {
    this.maxFitZoom = maxFitZoom;
  }

  setHoverNode(id: string | null): void {
    if (this.hoverId === id) return;
    this.hoverId = id;
    this.labelsDirty = true;
    this.requestRender();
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
    neighborIds?: string[],
  ): void {
    this.settleEntranceForGesture();
    const node = this.data?.byId.get(nodeId);
    if (!node) return;
    const framed =
      neighborIds && neighborIds.length > 0
        ? focusFrameCamera(
            this.data?.nodes ?? [],
            nodeId,
            neighborIds,
            this.viewport,
            zoom,
          )
        : null;
    this.camera.flyTo(
      framed ?? {
        x: node.x ?? 0,
        y: node.y ?? 0,
        zoom: zoom ?? this.camera.state.zoom,
      },
      duration,
    );
    this.requestRender();
  }

  centerOnPoint(x: number, y: number, duration = 120): void {
    this.settleEntranceForGesture();
    this.camera.flyTo({ x, y, zoom: this.camera.state.zoom }, duration);
    this.requestRender();
  }

  replayEntrance(): void {
    if (!this.data || !this.sim) return;
    if (this.liveDrag.isActive) this.liveDrag.cancel(true);
    if (this.entrance.isActive) this.finishEntrance(true);
    if (this.sim.layout !== "bloom") {
      this.zoomToFit();
      return;
    }
    this.startBloomEntrance();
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
    return fitCameraForNodes(
      this.data?.nodes ?? [],
      this.viewport,
      this.maxFitZoom,
    );
  }

  zoomToFit(duration = 500): void {
    if (this.entrance.isActive) this.finishEntrance(false);
    const target = this.computeFitTarget();
    if (!target) return;
    this.camera.flyTo(target, duration);
    this.requestRender();
  }

  resetView(duration = 500): void {
    this.zoomToFit(duration);
  }

  zoom(zoom: number, duration = 300): void {
    if (this.entrance.isActive) this.finishEntrance(false);
    this.camera.flyTo(
      { x: this.camera.state.x, y: this.camera.state.y, zoom },
      duration,
    );
    this.requestRender();
  }

  zoomBy(factor: number, duration = 300): void {
    if (this.entrance.isActive) this.finishEntrance(false);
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

  private emitHover(id: string | null): void {
    if (this.lastEmittedHover === id) return;
    this.lastEmittedHover = id;
    this.opts.onHover(id);
  }

  // ── Reactivity for tests / shell sync ─────────────────────────────────────
  sparkCount(): number {
    return focusSparkCount(
      this.focusPlan,
      this.animateLinks,
      this.isReducedMotion(),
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
    this.input.dispose();
    this.camera.cancel();
    this.liveDrag.cancel(false);
    this.entrance.reset();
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
