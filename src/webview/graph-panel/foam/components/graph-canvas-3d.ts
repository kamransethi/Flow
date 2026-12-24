/**
 * Cinematic 3D knowledge-graph canvas (spec 183). A thin Lit shell around
 * Graph3DRenderer: property plumbing, events, DOM labels and keyboard access.
 */
import { LitElement, html, css } from "lit";
import { customElement, property, query } from "lit/decorators.js";
import type { GraphLabelMode } from "../../../../shared/messageTypes";
import type {
  ResolvedStyle,
  Forces,
  Labels,
  LinkAnimation,
  GraphStates,
} from "../lib/types";
import type { VisibleGraph } from "../lib/graph-view-model";
import type { GroupRule } from "../protocol";
import { Graph3DRenderer } from "../lib/graph-3d-renderer";
import { attachGraphCanvasKeyboard } from "./graph-canvas-keyboard";

@customElement("foam-graph-canvas-3d")
export class GraphCanvas3D extends LitElement {
  static styles = css`
    :host {
      display: block;
      position: absolute;
      inset: 0;
    }
    #canvas-container-3d {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }
    #label-layer {
      position: absolute;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
    }
    .cluster-label {
      position: absolute;
      left: 0;
      top: 0;
      padding: 2px 8px;
      border: 1px solid
        color-mix(in srgb, var(--graph-label-muted) 22%, transparent);
      border-radius: 999px;
      background: color-mix(in srgb, var(--graph-bg) 72%, transparent);
      color: var(--graph-label-muted);
      font: 600 10px/1.4 var(--graph-font, system-ui, sans-serif);
      letter-spacing: 0.16em;
      text-transform: uppercase;
      white-space: nowrap;
      opacity: 0;
      transition: opacity 0.2s ease;
      will-change: transform, opacity;
    }
    .cluster-label.is-visible {
      opacity: 0.86;
    }
    .node-label {
      position: absolute;
      left: 0;
      top: 0;
      overflow: hidden;
      max-width: 240px;
      color: var(--graph-label-muted);
      line-height: 1.25;
      text-overflow: ellipsis;
      text-shadow: 0 1px 4px
        color-mix(in srgb, var(--graph-bg) 82%, transparent);
      white-space: nowrap;
      opacity: 0;
      transition: opacity 0.18s ease;
      will-change: transform, opacity;
    }
    .node-label.is-visible {
      opacity: 1;
    }
    .node-label.is-selected {
      padding: 3px 8px;
      border: 1px solid
        color-mix(in srgb, var(--graph-label-active) 22%, transparent);
      border-radius: 8px;
      background: color-mix(in srgb, var(--graph-bg) 78%, transparent);
      color: var(--graph-label-active);
      text-shadow: none;
    }
    .node-label.is-missing {
      font-style: italic;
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
    collide: 1,
    repel: 10,
    link: 30,
    velocityDecay: 0.4,
  };
  @property({ type: Object }) labels: Labels = { fade: 0 };
  @property({ type: String }) labelMode: GraphLabelMode = "zoom";
  @property({ type: Number }) nodeFontSizeMultiplier = 1;
  @property({ type: Number }) nodeSizeMultiplier = 2;
  @property({ type: String }) hoverNodeId: string | null = null;
  @property({ type: Number }) linkWidthMultiplier = 2;
  @property({ type: String }) animateLinks: LinkAnimation = "forward";
  @property({ type: Array }) groups: GroupRule[] = [];
  @property({ type: Number }) maxFitZoom: number | null = null;
  @property({ type: Boolean }) autoOrbit = true;

  @query("#canvas-container-3d") private container!: HTMLDivElement;
  @query("#label-layer") private labelLayer!: HTMLDivElement;
  @query("#tooltip") private tooltip!: HTMLDivElement;

  private rendererScene: Graph3DRenderer | null = null;
  private detachKeyboard: (() => void) | null = null;
  private keyboardFocusId: string | null = null;

  render() {
    return html`
      <div id="canvas-container-3d"></div>
      <div id="label-layer"></div>
      <div id="tooltip" role="tooltip" hidden></div>
    `;
  }

  firstUpdated() {
    this.rendererScene = new Graph3DRenderer({
      container: this.container,
      labelLayer: this.labelLayer,
      tooltip: this.tooltip,
      onHover: (id) => this.emit("canvas-node-hover", id),
      onNodeClick: (detail) => this.emit("canvas-node-click", detail),
      onBackgroundClick: (detail) =>
        this.emit("canvas-background-click", detail),
      onLockChange: (detail) => {
        this.emit("canvas-lock-change", detail);
        if (!detail.locked) this.keyboardFocusId = null;
      },
    });
    this.syncAll();
    this.detachKeyboard = attachGraphCanvasKeyboard(this.container, {
      getNodes: () => this.rendererScene?.keyboardNodes() ?? [],
      getVisibleIds: () =>
        this.rendererScene?.visibleNodeIds() ?? new Set<string>(),
      getFocusId: () => this.keyboardFocusId,
      setFocusId: (id) => {
        this.keyboardFocusId = id;
      },
      centerNode: () => {
        /* Arrow navigation moves the hover ring; selection is Enter. */
      },
      emit: (eventName, detail) => {
        if (eventName === "canvas-node-click") {
          this.emit(eventName, {
            nodeId: (detail as { nodeId: string }).nodeId,
            append: false,
          });
        } else {
          this.emit(eventName, detail);
        }
      },
      fit: () => this.rendererScene?.zoomToFit(300),
      reset: () => this.rendererScene?.resetView(300),
    });
  }

  updated(changed: Map<string, unknown>) {
    if (!this.rendererScene) return;
    if (changed.has("visibleGraph")) {
      this.rendererScene.setVisibleGraph(this.visibleGraph);
    }
    if (changed.has("graphStyle") || changed.has("groups")) {
      this.rendererScene.setStyle(this.graphStyle, this.groups ?? []);
    }
    if (changed.has("graphStates")) {
      this.rendererScene.setStates(this.graphStates);
    }
    if (changed.has("hoverNodeId")) {
      this.rendererScene.setHoverNode(this.hoverNodeId);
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
    if (changed.has("autoOrbit")) {
      this.rendererScene.setAutoOrbit(this.autoOrbit);
    }
  }

  private syncAll(): void {
    const scene = this.rendererScene;
    if (!scene) return;
    scene.setStyle(this.graphStyle, this.groups ?? []);
    scene.setLabelOptions({
      labelMode: this.labelMode,
      labels: this.labels,
      nodeFontSizeMultiplier: this.nodeFontSizeMultiplier,
    });
    scene.setNodeSizeMultiplier(this.nodeSizeMultiplier);
    scene.setLinkWidthMultiplier(this.linkWidthMultiplier);
    scene.setAnimateLinks(this.animateLinks);
    scene.setAutoOrbit(this.autoOrbit);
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

  exportImage(): string | null {
    return this.rendererScene?.exportImage() ?? null;
  }

  disconnectedCallback() {
    this.detachKeyboard?.();
    this.detachKeyboard = null;
    this.rendererScene?.dispose();
    this.rendererScene = null;
    super.disconnectedCallback();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "foam-graph-canvas-3d": GraphCanvas3D;
  }
}
