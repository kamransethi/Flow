/**
 * Canvas2D knowledge-graph canvas (spec 221). A thin Lit shell around
 * Graph2DRenderer: property plumbing, events, shadow DOM canvases/tooltip,
 * keyboard access and the public canvas methods used by foam-graph.ts.
 */
import { LitElement, html, css } from "lit";
import { customElement, property, query, state } from "lit/decorators.js";
import type { GraphLabelMode } from "../../../../shared/messageTypes";
import type { GroupRule } from "../protocol";
import type {
  GraphStates,
  ResolvedStyle,
  Forces,
  Labels,
  LinkAnimation,
} from "../lib/types";
import type { VisibleGraph } from "../lib/graph-view-model";
import type { Graph2DEngineOptions } from "../lib/graph-2d-engine-contract";
import { Graph2DRenderer } from "../lib/graph-2d-renderer";
import { ensureGraphEngine } from "../../graphEngineLoader";
import { attachGraphCanvasKeyboard } from "./graph-canvas-keyboard";

export interface GraphViewportSize {
  width: number;
  height: number;
}

export interface ViewportPoint {
  x: number;
  y: number;
}

export interface GraphBounds {
  x: [number, number];
  y: [number, number];
}

export function measureGraphViewport(
  element: HTMLElement,
  fallback: GraphViewportSize,
): GraphViewportSize {
  const rect = element.getBoundingClientRect();
  const parent = element.parentElement;
  const parentRect = parent?.getBoundingClientRect();
  return {
    width:
      rect.width ||
      element.clientWidth ||
      parentRect?.width ||
      parent?.clientWidth ||
      fallback.width,
    height:
      rect.height ||
      element.clientHeight ||
      parentRect?.height ||
      parent?.clientHeight ||
      fallback.height,
  };
}

export function graphPointToViewport(
  transform: DOMMatrixReadOnly,
  x: number,
  y: number,
  devicePixelRatio: number,
): ViewportPoint {
  const ratio = devicePixelRatio || 1;
  return {
    x: (transform.a * x + transform.c * y + transform.e) / ratio,
    y: (transform.b * x + transform.d * y + transform.f) / ratio,
  };
}

export function computeLabelFontSize(
  baseFontSize: number,
  multiplier: number,
): number {
  return baseFontSize * multiplier;
}

export function computeLabelOpacity(
  state: string,
  globalScale: number,
  fillOpacity: number,
  getOpacity: (scale: number) => number,
  labels: Labels,
): number {
  if (labels === "always" || state === "highlighted") return 1;
  const opacity = getOpacity(globalScale);
  return state === "regular" ? opacity : Math.min(opacity, fillOpacity);
}

export function computeFitZoom(
  bounds: GraphBounds,
  viewport: GraphViewportSize,
  padding: number,
  maxZoom?: number | null,
): number {
  const availableWidth = Math.max(viewport.width - padding * 2, 1);
  const availableHeight = Math.max(viewport.height - padding * 2, 1);
  const graphWidth = Math.max(bounds.x[1] - bounds.x[0], 1e-12);
  const graphHeight = Math.max(bounds.y[1] - bounds.y[0], 1e-12);
  const fitZoom = Math.max(
    1e-12,
    Math.min(1e12, availableWidth / graphWidth, availableHeight / graphHeight),
  );
  return maxZoom == null ? fitZoom : Math.min(fitZoom, maxZoom);
}

@customElement("foam-graph-canvas")
export class GraphCanvas extends LitElement {
  static styles = css`
    :host {
      display: block;
      position: absolute;
      inset: 0;
    }
    #canvas-container {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      outline: none;
    }
    #canvas-container:focus-visible {
      outline: var(--focus-ring);
      outline-offset: -2px;
    }
    canvas {
      position: absolute;
      inset: 0;
      display: block;
      width: 100%;
      height: 100%;
      touch-action: none;
    }
    canvas.graph-2d-canvas {
      cursor: grab;
    }
    canvas.graph-2d-labels {
      pointer-events: none;
    }
    #tooltip {
      position: fixed;
      z-index: 100;
      max-width: 240px;
      padding: 6px 9px;
      border: 1px solid
        color-mix(in srgb, var(--graph-label-muted) 24%, transparent);
      border-radius: 8px;
      background: color-mix(in srgb, var(--graph-bg) 90%, transparent);
      color: var(--graph-label-active);
      pointer-events: none;
      box-shadow: 0 10px 24px
        color-mix(in srgb, var(--graph-bg) 72%, transparent);
    }
    #tooltip[hidden] {
      display: none;
    }
    #engine-status {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--graph-label-muted);
      font: 500 12px/1.4 var(--graph-font, system-ui, sans-serif);
      pointer-events: none;
    }
    .tooltip-title {
      font: 600 12px/1.3 var(--graph-font, system-ui, sans-serif);
    }
    .tooltip-meta {
      margin-top: 1px;
      color: var(--graph-label-muted);
      font: 400 11px/1.3 var(--graph-font, system-ui, sans-serif);
    }
  `;

  @property({ type: Object }) visibleGraph: VisibleGraph | null = null;
  @property({ type: Object }) graphStates: GraphStates | null = null;
  @property({ type: Object }) graphStyle: ResolvedStyle = {} as ResolvedStyle;
  @property({ type: Object }) forces: Forces = {
    collide: 2,
    repel: 30,
    link: 30,
    velocityDecay: 0.4,
  };
  @property({ type: Object }) labels: Labels = { fade: 0 };
  @property({ type: String }) labelMode: GraphLabelMode = "zoom";
  @property({ type: Number }) nodeFontSizeMultiplier: number = 1;
  @property({ type: Number }) nodeSizeMultiplier: number = 2;
  @property({ type: String }) hoverNodeId: string | null = null;
  @property({ type: Number }) linkWidthMultiplier: number = 2;
  @property({ type: String }) animateLinks: LinkAnimation = "forward";
  @property({ type: Boolean }) reducedMotion = false;
  @property({ type: Array }) groups: GroupRule[] = [];
  @property({ type: Number }) maxFitZoom: number | null = null;

  @query("#canvas-container") private container!: HTMLDivElement;

  @state() private engineState: "loading" | "ready" | "error" = "loading";
  private rendererScene: Graph2DRenderer | null = null;
  private canvas2d!: HTMLCanvasElement;
  private labelCanvas2d!: HTMLCanvasElement;
  private tooltipEl!: HTMLElement;
  private detachKeyboard: (() => void) | null = null;
  private keyboardFocusId: string | null = null;
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    this.emit("canvas-clear-focus", null);
    this.zoomToFit(500);
  };

  private clearFocusAndFit(duration: number): void {
    this.emit("canvas-clear-focus", null);
    this.rendererScene?.zoomToFit(duration);
  }

  render() {
    return html`
      <div id="canvas-container">
        <canvas class="graph-2d-canvas" aria-hidden="true"></canvas>
        <canvas class="graph-2d-labels" aria-hidden="true"></canvas>
        <div id="tooltip" role="tooltip" hidden></div>
        ${
          this.engineState === "loading"
            ? html`<div id="engine-status" role="status">
                Loading 2D graph…
              </div>`
            : this.engineState === "error"
              ? html`<div id="engine-status" role="alert">
                  The 2D graph could not be loaded.
                </div>`
              : null
        }
      </div>
    `;
  }

  firstUpdated() {
    const webgl = this.shadowRoot!.querySelector<HTMLCanvasElement>(
      "canvas.graph-2d-canvas",
    );
    const labels = this.shadowRoot!.querySelector<HTMLCanvasElement>(
      "canvas.graph-2d-labels",
    );
    const tooltip = this.shadowRoot!.querySelector<HTMLElement>("#tooltip");
    if (!webgl || !labels || !tooltip) {
      throw new Error("Missing 2D graph canvas elements");
    }
    this.canvas2d = webgl;
    this.labelCanvas2d = labels;
    this.tooltipEl = tooltip;
    this.attachInteractions();
    void this.mountRenderer();
  }

  private attachInteractions(): void {
    if (!this.detachKeyboard) {
      this.detachKeyboard = attachGraphCanvasKeyboard(this.container, {
        getNodes: () => this.rendererScene?.keyboardNodes() ?? [],
        getVisibleIds: () =>
          this.rendererScene?.visibleNodeIds() ?? new Set<string>(),
        getFocusId: () => this.keyboardFocusId,
        setFocusId: (id) => {
          this.keyboardFocusId = id;
          this.rendererScene?.setKeyboardFocus(id);
        },
        centerNode: (node) => {
          if (node.x !== undefined && node.y !== undefined) {
            this.rendererScene?.centerOnPoint(node.x, node.y, 120);
          }
        },
        emit: (eventName, detail) => this.emit(eventName, detail),
        fit: () => this.clearFocusAndFit(300),
        reset: () => {
          this.emit("canvas-clear-focus", null);
          this.rendererScene?.resetView(300);
        },
      });
      window.addEventListener("keydown", this.onKeyDown);
    }
  }

  private async mountRenderer(): Promise<void> {
    this.engineState = "loading";
    try {
      const factory = await ensureGraphEngine();
      if (!this.isConnected || this.rendererScene) return;
      const options: Graph2DEngineOptions = {
        container: this.container,
        canvas: this.canvas2d,
        labelCanvas: this.labelCanvas2d,
        tooltip: this.tooltipEl,
        onHover: (id) => this.emit("canvas-node-hover", id),
        onNodeClick: (detail) => this.emit("canvas-node-click", detail),
        onBackgroundClick: (detail) =>
          this.emit("canvas-background-click", detail),
        onZoom: (percent) => this.emit("canvas-zoom", percent),
      };
      this.rendererScene = new Graph2DRenderer(factory(options));
      this.engineState = "ready";
      this.syncAll();
      this.emit("canvas-engine-ready", null);
    } catch (error) {
      if (!this.isConnected) return;
      this.engineState = "error";
      this.emit("canvas-engine-error", {
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  connectedCallback() {
    super.connectedCallback();
    if (this.hasUpdated && !this.rendererScene) {
      this.attachInteractions();
      this.engineState = "loading";
      void this.mountRenderer();
    }
  }

  retry2DEngine(): void {
    if (this.engineState !== "error") return;
    void this.mountRenderer();
  }

  updated(changed: Map<string, unknown>) {
    if (!this.rendererScene) return;
    if (changed.has("graphStyle") || changed.has("groups")) {
      this.rendererScene.setStyle(this.graphStyle, this.groups);
    }
    if (changed.has("forces")) {
      this.rendererScene.setForces(this.forces);
    }
    if (
      changed.has("labelMode") ||
      changed.has("labels") ||
      changed.has("nodeFontSizeMultiplier")
    ) {
      this.rendererScene.setLabelOptions({
        labelMode: this.labelMode,
        labels: this.labels,
        nodeFontSizeMultiplier: this.nodeFontSizeMultiplier,
      });
    }
    if (changed.has("nodeSizeMultiplier")) {
      this.rendererScene.setNodeSizeMultiplier(this.nodeSizeMultiplier);
    }
    if (changed.has("linkWidthMultiplier")) {
      this.rendererScene.setLinkWidthMultiplier(this.linkWidthMultiplier);
    }
    if (changed.has("animateLinks")) {
      this.rendererScene.setAnimateLinks(this.animateLinks);
    }
    if (changed.has("reducedMotion")) {
      this.rendererScene.setReducedMotion(this.reducedMotion);
    }
    if (changed.has("maxFitZoom")) {
      this.rendererScene.setMaxFitZoom(this.maxFitZoom);
    }
    if (changed.has("visibleGraph")) {
      this.rendererScene.setVisibleGraph(this.visibleGraph);
    }
    if (changed.has("graphStates")) {
      this.rendererScene.setStates(this.graphStates);
    }
    if (changed.has("hoverNodeId")) {
      this.rendererScene.setHoverNode(this.hoverNodeId);
    }
  }

  private syncAll(): void {
    const scene = this.rendererScene;
    if (!scene) return;
    scene.setStyle(this.graphStyle, this.groups ?? []);
    scene.setForces(this.forces);
    scene.setLabelOptions({
      labelMode: this.labelMode,
      labels: this.labels,
      nodeFontSizeMultiplier: this.nodeFontSizeMultiplier,
    });
    scene.setNodeSizeMultiplier(this.nodeSizeMultiplier);
    scene.setLinkWidthMultiplier(this.linkWidthMultiplier);
    scene.setAnimateLinks(this.animateLinks);
    scene.setReducedMotion(this.reducedMotion);
    scene.setMaxFitZoom(this.maxFitZoom);
    scene.setVisibleGraph(this.visibleGraph);
    scene.setStates(this.graphStates);
    scene.setHoverNode(this.hoverNodeId);
  }

  private emit(eventName: string, detail: unknown): void {
    this.dispatchEvent(
      new CustomEvent(eventName, { detail, bubbles: true, composed: true }),
    );
  }

  centerOnNode(
    nodeId: string,
    zoom?: number,
    duration = 300,
    neighborIds?: string[],
  ): void {
    this.rendererScene?.centerOnNode(nodeId, zoom, duration, neighborIds);
  }

  zoomToFit(duration = 500): void {
    this.rendererScene?.zoomToFit(duration);
  }

  resetView(duration = 500): void {
    this.rendererScene?.resetView(duration);
  }

  zoom(zoom: number, duration = 300): void {
    this.rendererScene?.zoom(zoom, duration);
  }

  zoomBy(factor: number, duration = 300): void {
    this.rendererScene?.zoomBy(factor, duration);
  }

  replayEntrance(): void {
    this.rendererScene?.replayEntrance();
  }

  zoomPercent(): number {
    return this.rendererScene?.zoomPercent() ?? 100;
  }

  exportImage(): string | null {
    return this.rendererScene?.exportImage() ?? null;
  }

  sparkCount(): number {
    return this.rendererScene?.sparkCount() ?? 0;
  }

  arcCount(): number {
    return this.rendererScene?.arcCount() ?? 0;
  }

  nodeScreenPosition(nodeId: string): { x: number; y: number } | null {
    return this.rendererScene?.nodeScreenPosition(nodeId) ?? null;
  }

  disconnectedCallback() {
    window.removeEventListener("keydown", this.onKeyDown);
    this.detachKeyboard?.();
    this.detachKeyboard = null;
    this.rendererScene?.dispose();
    this.rendererScene = null;
    super.disconnectedCallback();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "foam-graph-canvas": GraphCanvas;
  }
}
