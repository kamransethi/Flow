/**
 * DOM label, tooltip and PNG-export text layer for the 3D graph (spec 183).
 * Cluster pills show in overview; node labels follow the shared selectLabels
 * strategy and only exist for currently picked nodes.
 */
import type { NodeInfo } from "../protocol";
import type { GraphLabelMode } from "../../../../shared/messageTypes";
import type { GraphStates, ResolvedStyle } from "./types";
import type { Graph3DLayout, LayoutCluster } from "./graph-3d-layout";
import {
  labelFocusSets,
  selectLabels,
  type LabelCandidate,
} from "./label-selection";
import {
  getNodeLabelColor,
  getNodeLabelText,
  paletteOf,
  tooltipMeta,
} from "./colors";
import { isMissingNode } from "./palette";

export interface LabelFrameInput {
  layout: Graph3DLayout;
  nodeInfo: Record<string, NodeInfo>;
  viewProjection: number[];
  width: number;
  height: number;
  cssScale: number;
  sizeScale: number;
  states: GraphStates | null;
  style: ResolvedStyle;
  labelMode: GraphLabelMode;
  nodeFontSizeMultiplier: number;
  labelZoom: number;
  focused: boolean;
}

interface ExportLabel {
  text: string;
  x: number;
  y: number;
  fontSize: number;
  weight: number;
  color: string;
  pill: boolean;
}

const NODE_POOL_LIMIT = 400;

function project(
  pv: number[],
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
): { x: number; y: number; w: number } | null {
  const w = pv[3] * x + pv[7] * y + pv[11] * z + pv[15];
  if (w <= 0.05) return null;
  const inv = 1 / w;
  const nx = (pv[0] * x + pv[4] * y + pv[8] * z + pv[12]) * inv;
  const ny = (pv[1] * x + pv[5] * y + pv[9] * z + pv[13]) * inv;
  return {
    x: (nx * 0.5 + 0.5) * width,
    y: (-ny * 0.5 + 0.5) * height,
    w,
  };
}

export class Graph3DLabelLayer {
  private clusterEls = new Map<
    string,
    { el: HTMLDivElement; cluster: LayoutCluster }
  >();
  private nodeEls = new Map<string, HTMLDivElement>();
  private measureCanvas = document.createElement("canvas");
  private measureCtx = this.measureCanvas.getContext("2d");
  private widths = new Map<string, number>();
  private lastClusters: ExportLabel[] = [];
  private lastNodes: ExportLabel[] = [];
  private lastFont = "";

  constructor(
    private readonly layer: HTMLElement,
    private readonly tooltip: HTMLElement,
  ) {}

  clear(): void {
    this.layer.replaceChildren();
    this.clusterEls.clear();
    this.nodeEls.clear();
    this.widths.clear();
    this.lastClusters = [];
    this.lastNodes = [];
    this.hideTooltip();
  }

  clearNodeLabels(): void {
    for (const el of this.nodeEls.values()) el.remove();
    this.nodeEls.clear();
    this.lastNodes = [];
  }

  setClusters(clusters: readonly LayoutCluster[]): void {
    for (const { el } of this.clusterEls.values()) el.remove();
    this.clusterEls.clear();
    this.lastClusters = [];
    for (const cluster of clusters) {
      const el = document.createElement("div");
      el.className = "cluster-label";
      el.textContent = cluster.label;
      this.layer.appendChild(el);
      this.clusterEls.set(cluster.key, { el, cluster });
    }
  }

  showTooltip(info: NodeInfo, clientX: number, clientY: number): void {
    const title = getNodeLabelText(info);
    const meta = tooltipMeta(info);
    this.tooltip.replaceChildren();
    const titleEl = document.createElement("div");
    titleEl.className = "tooltip-title";
    titleEl.textContent = title;
    const metaEl = document.createElement("div");
    metaEl.className = "tooltip-meta";
    metaEl.textContent = meta;
    this.tooltip.append(titleEl, metaEl);
    this.tooltip.hidden = false;
    const x = Math.min(clientX + 14, window.innerWidth - 248);
    const y = Math.min(clientY + 16, window.innerHeight - 52);
    this.tooltip.style.left = `${Math.max(8, x)}px`;
    this.tooltip.style.top = `${Math.max(8, y)}px`;
  }

  hideTooltip(): void {
    this.tooltip.hidden = true;
  }

  update(input: LabelFrameInput): void {
    this.updateClusters(input);
    this.updateNodes(input);
  }

  private updateClusters(input: LabelFrameInput): void {
    const { viewProjection, width, height, focused } = input;
    this.lastClusters = [];
    for (const { el, cluster } of this.clusterEls.values()) {
      if (focused) {
        el.classList.remove("is-visible");
        continue;
      }
      const p = project(
        viewProjection,
        cluster.center.x,
        cluster.center.y,
        cluster.center.z,
        width,
        height,
      );
      if (!p || p.w < cluster.radius * 1.35) {
        el.classList.remove("is-visible");
        continue;
      }
      const rpx = (cluster.radius * input.cssScale) / p.w;
      const x = p.x;
      const y = p.y - rpx * 0.74;
      if (x < -160 || x > width + 160 || y < -40 || y > height + 40) {
        el.classList.remove("is-visible");
        continue;
      }
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
      el.classList.add("is-visible");
      this.lastClusters.push({
        text: cluster.label.toUpperCase(),
        x,
        y,
        fontSize: 10,
        weight: 600,
        color: paletteOf(input.style).labelMuted,
        pill: true,
      });
    }
  }

  private updateNodes(input: LabelFrameInput): void {
    const {
      layout,
      nodeInfo,
      viewProjection,
      width,
      height,
      states,
      style,
      labelMode,
      nodeFontSizeMultiplier,
      labelZoom,
    } = input;
    const fontSize = Math.max(
      7,
      (style.fontSize || 11) * nodeFontSizeMultiplier,
    );
    const font = `${fontSize}px ${style.fontFamily || "system-ui"}`;
    if (font !== this.lastFont) {
      this.lastFont = font;
      this.widths.clear();
      this.nodeEls.clear();
      this.layer.querySelectorAll(".node-label").forEach((el) => el.remove());
    }
    const candidates: LabelCandidate[] = [];
    for (const node of layout.nodes) {
      const info = nodeInfo[node.id];
      if (!info) continue;
      const p = project(viewProjection, node.x, node.y, node.z, width, height);
      if (!p) continue;
      if (p.x < -120 || p.x > width + 120 || p.y < -120 || p.y > height + 120) {
        continue;
      }
      const text = getNodeLabelText(info);
      let tw = this.widths.get(text);
      if (tw === undefined) {
        if (this.measureCtx) {
          this.measureCtx.font = font;
          tw = this.measureCtx.measureText(text).width;
        } else {
          tw = text.length * fontSize * 0.6;
        }
        this.widths.set(text, tw);
      }
      const radiusPx = (node.radius * input.sizeScale * input.cssScale) / p.w;
      const offset = Math.max(4, radiusPx * 0.8) + 4;
      candidates.push({
        id: node.id,
        degree: node.degree,
        x: p.x - tw / 2,
        y: p.y + offset,
        width: tw,
        height: fontSize + 2,
      });
    }
    const { focusIds, neighborIds } = labelFocusSets(states);
    const picked = selectLabels({
      mode: labelMode,
      zoom: labelZoom,
      focusIds,
      neighborIds,
      nodes: candidates,
      avoid: [],
    });
    this.lastNodes = [];
    for (const cand of candidates) {
      if (!picked.has(cand.id)) continue;
      const info = nodeInfo[cand.id];
      if (!info) continue;
      const state = states?.nodeStates.get(cand.id) ?? "regular";
      const color = getNodeLabelColor(
        state,
        1,
        style,
        isMissingNode(info),
      ).toString();
      const weight = state === "highlighted" ? 600 : 500;
      this.drawDomNodeLabel(
        cand.id,
        cand.x,
        cand.y,
        fontSize,
        weight,
        color,
        state,
        getNodeLabelText(info),
        isMissingNode(info),
      );
      this.lastNodes.push({
        text: getNodeLabelText(info),
        x: cand.x,
        y: cand.y,
        fontSize,
        weight,
        color,
        pill: state === "highlighted",
      });
    }
    for (const [id, el] of this.nodeEls) {
      if (!picked.has(id)) el.classList.remove("is-visible");
    }
    if (this.nodeEls.size > NODE_POOL_LIMIT) {
      for (const [id, el] of this.nodeEls) {
        if (!picked.has(id)) {
          el.remove();
          this.nodeEls.delete(id);
        }
      }
    }
  }

  private drawDomNodeLabel(
    id: string,
    x: number,
    y: number,
    fontSize: number,
    weight: number,
    color: string,
    state: string,
    text: string,
    missing: boolean,
  ): void {
    let el = this.nodeEls.get(id);
    if (!el) {
      el = document.createElement("div");
      this.layer.appendChild(el);
      this.nodeEls.set(id, el);
    }
    el.className = `node-label${state === "highlighted" ? " is-selected" : ""}${missing ? " is-missing" : ""}`;
    el.textContent = text;
    el.style.fontSize = `${fontSize}px`;
    el.style.fontWeight = String(weight);
    el.style.color = color;
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    el.classList.add("is-visible");
  }

  drawExport(ctx: CanvasRenderingContext2D, background: string): void {
    ctx.save();
    ctx.textBaseline = "middle";
    for (const label of [...this.lastClusters, ...this.lastNodes]) {
      ctx.font = `${label.weight} ${label.fontSize}px system-ui, sans-serif`;
      if (label.pill) {
        const w = ctx.measureText(label.text).width;
        ctx.fillStyle = background;
        ctx.beginPath();
        ctx.roundRect(
          label.x - w / 2 - 9,
          label.y - label.fontSize * 0.85,
          w + 18,
          label.fontSize * 1.7,
          9,
        );
        ctx.fill();
        ctx.fillStyle = label.color;
        ctx.textAlign = "center";
        ctx.fillText(label.text, label.x, label.y);
      } else {
        ctx.textAlign = "left";
        ctx.lineWidth = 3;
        ctx.strokeStyle = background;
        ctx.strokeText(label.text, label.x, label.y);
        ctx.fillStyle = label.color;
        ctx.fillText(label.text, label.x, label.y);
      }
    }
    ctx.restore();
  }
}
