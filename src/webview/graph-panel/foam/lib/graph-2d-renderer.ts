/**
 * Bespoke GPU 2D graph renderer (spec 184): three.js orthographic WebGL scene,
 * d3-force layout wiring, camera flights, pointer/keyboard input, demand-driven
 * frames and PNG export. Driven by graph-canvas.ts through the existing props.
 */
import * as THREE from "three";
import type { GraphLabelMode } from "../../../../shared/messageTypes";
import type { GroupRule } from "../protocol";
import type { VisibleGraph } from "./graph-view-model";
import type {
  Forces,
  GraphStates,
  Labels,
  LinkAnimation,
  ResolvedStyle,
} from "./types";
import {
  Graph2DCamera,
  clampCameraZoom,
  computeFitCamera,
  prefersReducedMotion2D,
  screenToGraph,
  graphToScreen,
  type CameraBounds,
  type CameraViewport,
  type Graph2DCameraState,
} from "./graph-2d-camera";
import {
  buildGraph2DData,
  graph2DNodeRadius,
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
import { Graph2DScene } from "./graph-2d-scene";
import { Graph2DLabelLayer } from "./graph-2d-labels";
import { arcStateFromGraphStates, planFocusArcs } from "./graph-2d-focus";
import { getDefaultStyle } from "./defaults";
import { getCSSVar } from "./defaults";

export interface Graph2DRendererOptions {
  container: HTMLElement;
  canvas: HTMLCanvasElement;
  labelCanvas: HTMLCanvasElement;
  tooltip: HTMLElement;
  onHover: (id: string | null) => void;
  onNodeClick: (detail: { nodeId: string; append: boolean }) => void;
  onBackgroundClick: (detail: { append: boolean }) => void;
  onZoom: (percent: number) => void;
}

export interface Graph2DLabelOptions {
  labelMode: GraphLabelMode;
  labels: Labels;
  nodeFontSizeMultiplier: number;
}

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

function hasDepthNodes(data: Graph2DData): boolean {
  for (const node of data.nodes) {
    if (typeof node.info.properties.depth === "number") return true;
  }
  return false;
}

// The previous force-graph view started 1.5x zoomed in and eased out to fit
// the settled layout over 500 ms; keep that opening zoom flight.
const STARTUP_ZOOM_BOOST = 1.5;
const STARTUP_ZOOM_MS = 500;
const AMBIENT_PULSE = 0.12;

export class Graph2DRenderer {
  private readonly threeRenderer: THREE.WebGLRenderer;
  private readonly threeScene = new THREE.Scene();
  private readonly threeCamera: THREE.OrthographicCamera;
  private readonly scene = new Graph2DScene();
  private readonly camera: Graph2DCamera;
  private readonly labels: Graph2DLabelLayer;
  private readonly resizeObserver: ResizeObserver;
  private readonly labelCanvas: HTMLCanvasElement;

  private data: Graph2DData | null = null;
  private sim: Graph2DSimulationHandle | null = null;
  private graphStates: GraphStates | null = null;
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

  constructor(private readonly opts: Graph2DRendererOptions) {
    this.labelCanvas = opts.labelCanvas;
    this.threeCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    this.threeRenderer = new THREE.WebGLRenderer({
      canvas: opts.canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true,
    });
    this.threeRenderer.setClearColor(new THREE.Color(), 0);
    this.threeRenderer.outputColorSpace = THREE.SRGBColorSpace;
    this.threeRenderer.toneMapping = THREE.NoToneMapping;
    this.threeScene.add(this.scene.root);
    this.labels = new Graph2DLabelLayer(opts.labelCanvas, opts.tooltip);
    this.camera = new Graph2DCamera((state) => {
      this.onCameraChange(state);
    });
    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(opts.container);
    this.resize();
  }

  private get viewport(): CameraViewport {
    return { width: this.width, height: this.height };
  }

  private bindEvents(): void {
    const canvas = this.opts.canvas;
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
    if (width === this.width && height === this.height && this.raf !== null) {
      return;
    }
    this.width = width;
    this.height = height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.threeRenderer.setPixelRatio(this.dpr);
    this.threeRenderer.setSize(width, height, false);
    this.labels.resize(width, height, this.dpr);
    this.threeCamera.left = -width / 2;
    this.threeCamera.right = width / 2;
    this.threeCamera.top = height / 2;
    this.threeCamera.bottom = -height / 2;
    this.threeCamera.updateProjectionMatrix();
    this.scene.setCameraUniforms(this.camera.state.zoom, this.dpr);
    this.updateThreeCamera();
    this.labelsDirty = true;
    this.requestRender();
  }

  private updateThreeCamera(): void {
    const state = this.camera.state;
    this.threeCamera.position.set(state.x, -state.y, 10);
    this.threeCamera.lookAt(state.x, -state.y, 0);
    this.threeCamera.zoom = state.zoom;
    this.threeCamera.updateProjectionMatrix();
  }

  private onCameraChange(state: Graph2DCameraState): void {
    this.scene.setCameraUniforms(state.zoom, this.dpr);
    this.updateThreeCamera();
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
    this.time += dt / 994;
    let cameraAnimating = false;
    if (this.camera.isAnimating()) {
      cameraAnimating = this.camera.step(now);
    }
    const reducedMotion = prefersReducedMotion2D();
    const sparksActive = this.scene.updateSparks(
      this.time,
      this.animateLinks,
      reducedMotion,
    );
    this.scene.setPulse(
      this.time,
      !reducedMotion && (cameraAnimating || sparksActive) ? AMBIENT_PULSE : 0,
    );
    this.renderNow();
    this.inFrame = false;
    if (cameraAnimating || sparksActive) {
      this.raf = requestAnimationFrame((t) => this.frame(t));
    }
  }

  private renderNow(): void {
    this.threeRenderer.render(this.threeScene, this.threeCamera);
    if (!this.labelsDirty) return;
    const data = this.data;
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

  private applySceneState(): void {
    if (!this.data) return;
    const { nodeStates, linkStates } = arcStateFromGraphStates(
      this.graphStates,
    );
    const focusPlan = planFocusArcs(
      this.data.links,
      linkStates,
      nodeStates,
      this.style,
    );
    this.scene.updateStyles({
      style: this.style,
      groups: this.groups,
      states: this.graphStates,
      focusPlan,
      linkWidthMultiplier: this.linkWidthMultiplier,
    });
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
    if (data.nodes.length > 0) {
      const depthOf = (id: string): number | undefined => {
        const depth = data.byId.get(id)?.info.properties.depth;
        return typeof depth === "number" ? depth : undefined;
      };
      this.sim = createGraph2DSimulation(data, {
        forces: this.forces,
        ...(hasDepthNodes(data) ? { depthOf } : {}),
        seed: SIMULATION_SEED,
      });
      this.sim.simulation.on("tick", () => {
        if (this.disposed) return;
        this.scene.syncPositions();
        this.labelsDirty = true;
        this.requestRender();
      });
    } else {
      this.sim = null;
    }
    this.scene.setData(data);
    this.scene.setCameraUniforms(this.camera.state.zoom, this.dpr);
    this.applySceneState();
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
    this.applySceneState();
  }

  setStyle(style: ResolvedStyle, groups?: GroupRule[]): void {
    this.style = style;
    this.groups = [...(groups ?? style.groups ?? [])];
    this.applySceneState();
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
    this.applySceneState();
  }

  setLinkWidthMultiplier(multiplier: number): void {
    if (multiplier === this.linkWidthMultiplier) return;
    this.linkWidthMultiplier = multiplier;
    this.applySceneState();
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
    const source = this.threeRenderer.domElement;
    if (source.width === 0 || source.height === 0) return null;
    this.labelsDirty = true;
    this.renderNow();
    const out = document.createElement("canvas");
    out.width = source.width;
    out.height = source.height;
    const ctx = out.getContext("2d");
    if (!ctx) return null;
    const background = this.style.background || getCSSVar("--graph-bg");
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(source, 0, 0);
    ctx.drawImage(this.labelCanvas, 0, 0, out.width, out.height);
    return out.toDataURL("image/png");
  }

  // ── Pointer input ─────────────────────────────────────────────────────────
  private localPoint(
    clientX: number,
    clientY: number,
  ): { x: number; y: number } {
    const rect = this.opts.canvas.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  private pickNode(clientX: number, clientY: number): Graph2DNode | null {
    if (!this.data) return null;
    const local = this.localPoint(clientX, clientY);
    let best: Graph2DNode | null = null;
    let bestScore = Infinity;
    const zoom = this.camera.state.zoom;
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
      const radiusPx = node.radius * zoom;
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
    const local = this.localPoint(event.clientX, event.clientY);
    const graph = screenToGraph(this.camera.state, local, this.viewport);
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
      hit.fx = graph.x;
      hit.fy = graph.y;
      this.sim?.reheat(0.35, 0.12);
    }
    try {
      this.opts.canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture can fail for synthetic events.
    }
    this.opts.canvas.style.cursor = "grabbing";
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
        this.scene.syncPositions();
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
    this.opts.canvas.style.cursor = hit ? "pointer" : "grab";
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
    this.opts.canvas.style.cursor = "grab";
    try {
      this.opts.canvas.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture may already be gone.
    }
    if (drag.mode === "node" && drag.node) {
      this.sim?.release();
      if (!drag.moved) {
        this.opts.onNodeClick({
          nodeId: drag.node.id,
          append: event.shiftKey,
        });
      }
    } else if (!drag.moved) {
      this.opts.onBackgroundClick({ append: event.shiftKey });
    }
  };

  private readonly onPointerCancel = (): void => {
    if (this.drag?.mode === "node") this.sim?.release();
    this.drag = null;
    this.opts.canvas.style.cursor = "grab";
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
  };

  // ── Reactivity for tests / shell sync ─────────────────────────────────────
  sparkCount(): number {
    if (this.animateLinks === "off" || prefersReducedMotion2D()) return 0;
    return this.scene.sparkCountForTests();
  }

  arcCount(): number {
    return this.scene.arcCountForTests();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.raf !== null) cancelAnimationFrame(this.raf);
    this.raf = null;
    this.resizeObserver.disconnect();
    const canvas = this.opts.canvas;
    canvas.removeEventListener("pointerdown", this.onPointerDown);
    canvas.removeEventListener("pointermove", this.onPointerMove);
    canvas.removeEventListener("pointerup", this.onPointerUp);
    canvas.removeEventListener("pointercancel", this.onPointerCancel);
    canvas.removeEventListener("pointerleave", this.onPointerLeave);
    canvas.removeEventListener("wheel", this.onWheel);
    this.sim?.stop();
    this.sim?.simulation.on("tick", null);
    this.sim = null;
    this.labels.hideTooltip();
    this.scene.dispose();
    this.threeRenderer.dispose();
  }
}
