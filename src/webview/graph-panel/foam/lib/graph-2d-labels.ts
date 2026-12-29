/**
 * Canvas2D label/badge overlay and hover tooltip for the GPU 2D graph renderer
 * (spec 184). Label picking uses the shared selectLabels strategy and existing
 * label colours; the WebGL canvas underneath owns nodes, links and arcs.
 */
import { rgb } from "d3-color";
import type { GraphLabelMode } from "../../../../shared/messageTypes";
import { graph2DScreenRadius, type Graph2DNode } from "./graph-2d-data";
import type { NodeInfo } from "../protocol";
import type { Graph2DCameraState, CameraViewport } from "./graph-2d-camera";
import { graphToScreen } from "./graph-2d-camera";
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
import { LESSENED_NODE_OPACITY } from "./colors";
import { isMissingNode } from "./palette";
import type { EntranceRenderState } from "./graph-2d-entrance";
import type { GraphStates, Labels, ResolvedStyle } from "./types";

export interface LabelDrawInput {
  nodes: readonly Graph2DNode[];
  states: GraphStates | null;
  style: ResolvedStyle;
  camera: Graph2DCameraState;
  viewport: CameraViewport;
  dpr: number;
  labelMode: GraphLabelMode;
  labels: Labels;
  nodeFontSizeMultiplier: number;
  keyboardFocusId: string | null;
  hoverId?: string | null;
  entrance?: EntranceRenderState | null;
}

/** Non-focused labels drawn in the 2D overview (spec 221 T013). */
export const MAX_NON_FOCUSED_LABELS_2D = 64;

interface LabelBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface DrawCandidate extends LabelCandidate {
  node: Graph2DNode;
  state: "regular" | "highlighted" | "lessened";
  text: string;
  screenX: number;
  screenY: number;
  textWidth: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export class Graph2DLabelLayer {
  private readonly ctx: CanvasRenderingContext2D | null;
  private widths = new Map<string, number>();
  private lastFont = "";
  private lastCanvasWidth = 0;
  private lastCanvasHeight = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly tooltip: HTMLElement,
  ) {
    this.ctx = canvas.getContext("2d");
  }

  resize(width: number, height: number, dpr: number): void {
    const pixelWidth = Math.max(1, Math.round(width * dpr));
    const pixelHeight = Math.max(1, Math.round(height * dpr));
    if (
      pixelWidth !== this.lastCanvasWidth ||
      pixelHeight !== this.lastCanvasHeight
    ) {
      this.lastCanvasWidth = pixelWidth;
      this.lastCanvasHeight = pixelHeight;
      this.canvas.width = pixelWidth;
      this.canvas.height = pixelHeight;
    }
  }

  clear(viewport: CameraViewport, dpr: number): void {
    if (!this.ctx) return;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.clearRect(0, 0, viewport.width, viewport.height);
  }

  draw(input: LabelDrawInput): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const { nodes, states, style, camera, viewport, dpr } = input;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, viewport.width, viewport.height);
    if (nodes.length === 0) return;

    const fontSize = Math.max(
      1,
      (style.fontSize || 11) * input.nodeFontSizeMultiplier,
    );
    const family = style.fontFamily || "sans-serif";
    const font = `${fontSize}px ${family}`;
    if (font !== this.lastFont) {
      this.lastFont = font;
      this.widths.clear();
    }
    const zoom = camera.zoom;
    const background = rgb(style.background || paletteOf(style).labelActive);

    const { focusIds, neighborIds } = labelFocusSets(states);
    const hoverIds = new Set<string>();
    if (input.hoverId) hoverIds.add(input.hoverId);
    const focusActive = focusIds.size > 0 || hoverIds.size > 0;
    const focus = new Set(focusIds);
    for (const id of hoverIds) focus.add(id);
    if (input.keyboardFocusId) {
      const exists = nodes.some((n) => n.id === input.keyboardFocusId);
      if (exists) focus.add(input.keyboardFocusId);
    }
    const selectedIds = new Set<string>();
    for (const id of focus) if (!hoverIds.has(id)) selectedIds.add(id);

    const candidates: DrawCandidate[] = [];
    const avoid: LabelBox[] = [];
    for (const node of nodes) {
      const screen = graphToScreen(
        camera,
        { x: node.x ?? 0, y: node.y ?? 0 },
        viewport,
      );
      const radiusPx = graph2DScreenRadius(node);
      if (
        screen.x < -160 ||
        screen.x > viewport.width + 160 ||
        screen.y < -80 ||
        screen.y > viewport.height + 80
      ) {
        continue;
      }
      if (
        screen.x > -radiusPx - 4 &&
        screen.x < viewport.width + radiusPx + 4 &&
        screen.y > -radiusPx - 4 &&
        screen.y < viewport.height + radiusPx + 4
      ) {
        avoid.push({
          x: screen.x - radiusPx - 2,
          y: screen.y - radiusPx - 2,
          width: radiusPx * 2 + 4,
          height: radiusPx * 2 + 4,
        });
      }
      const labelEntrance = input.entrance?.nodeLabel.get(node.id) ?? 1;
      if (labelEntrance <= 0.02) continue;
      const text = getNodeLabelText(node.info);
      const missing = isMissingNode(node.info);
      const widthKey = `${missing ? "i" : "r"}|${font}\u0000${text}`;
      let textWidth = this.widths.get(widthKey);
      if (textWidth === undefined) {
        ctx.font = `${missing ? "italic " : ""}${font}`;
        textWidth = ctx.measureText(text).width;
        this.widths.set(widthKey, textWidth);
      }
      const labelY = screen.y + radiusPx + 4;
      const labelHeight = fontSize + 2;
      const labelX = screen.x - textWidth / 2;
      if (
        labelX + textWidth < 0 ||
        labelX > viewport.width ||
        labelY + labelHeight < 0 ||
        labelY > viewport.height
      ) {
        continue;
      }
      const state = states?.nodeStates.get(node.id) ?? "regular";
      candidates.push({
        id: node.id,
        node,
        state,
        text,
        degree: node.degree,
        tag: node.info.type === "tag",
        x: labelX,
        y: labelY,
        width: textWidth,
        height: labelHeight,
        screenX: screen.x,
        screenY: labelY,
        textWidth,
      });
    }

    const zoomThreshold =
      typeof input.labels === "object" ? 3 - input.labels.fade : undefined;
    const picked = selectLabels({
      mode: focusActive ? "hover" : input.labelMode,
      zoom,
      focusIds: focus,
      neighborIds,
      hoverIds,
      selectedIds,
      maxNonFocused: MAX_NON_FOCUSED_LABELS_2D,
      nodes: candidates,
      avoid,
      zoomThreshold,
    });

    const visible = candidates.filter((c) => picked.has(c.id));
    // Focused pills draw on top of regular labels.
    visible.sort((a, b) => {
      const fa = focus.has(a.id) ? 1 : 0;
      const fb = focus.has(b.id) ? 1 : 0;
      return fa - fb;
    });

    const labelsForOpacity: Labels | "always" =
      input.labelMode === "zoom" ? input.labels : "always";
    const zoomOpacity =
      typeof labelsForOpacity === "object"
        ? clamp((zoom - (3 - labelsForOpacity.fade)) / 0.8, 0, 1)
        : 1;

    for (const cand of visible) {
      const { node, state, text } = cand;
      const missing = isMissingNode(node.info);
      const labelEntrance = input.entrance?.nodeLabel.get(node.id) ?? 1;
      const focusNeighbor = focusActive && neighborIds.has(node.id);
      const baseOpacity =
        labelsForOpacity === "always" ||
        state === "highlighted" ||
        focusNeighbor
          ? 1
          : state === "regular"
            ? zoomOpacity
            : Math.min(zoomOpacity, LESSENED_NODE_OPACITY);
      const opacity = baseOpacity * labelEntrance;
      if (opacity <= 0.02) continue;
      const color = getNodeLabelColor(state, opacity, style, missing);
      const colorCss = color.toString();
      const bold = state === "highlighted";
      const cy = cand.y + cand.height / 2;
      ctx.save();
      if (bold) {
        const padX = 8;
        const pillHeight = fontSize + 7;
        const pillX = cand.screenX - cand.textWidth / 2 - padX;
        const pillY = cy - pillHeight / 2;
        ctx.globalAlpha = opacity;
        ctx.fillStyle = background.copy({ opacity: 0.82 }).toString();
        ctx.strokeStyle = color.copy({ opacity: 0.24 }).toString();
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(pillX, pillY, cand.textWidth + padX * 2, pillHeight, 7);
        ctx.fill();
        ctx.stroke();
        ctx.font = `${missing ? "italic " : ""}${fontSize}px ${family}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = colorCss;
        ctx.fillText(text, cand.screenX, cy + 0.5);
      } else {
        ctx.globalAlpha = Math.max(0.05, opacity);
        ctx.font = `${missing ? "italic " : ""}${fontSize}px ${family}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineWidth = 3;
        ctx.strokeStyle = background.copy({ opacity: 0.82 }).toString();
        ctx.strokeText(text, cand.screenX, cy + 0.5);
        ctx.fillStyle = color.copy({ opacity: 1 }).toString();
        ctx.fillText(text, cand.screenX, cy + 0.5);
      }
      ctx.restore();
    }
  }

  showTooltip(info: NodeInfo, clientX: number, clientY: number): void {
    const title = document.createElement("div");
    title.className = "tooltip-title";
    title.textContent = getNodeLabelText(info);
    const meta = document.createElement("div");
    meta.className = "tooltip-meta";
    meta.textContent = tooltipMeta(info);
    this.tooltip.replaceChildren(title, meta);
    this.tooltip.hidden = false;
    const x = Math.min(clientX + 14, window.innerWidth - 248);
    const y = Math.min(clientY + 16, window.innerHeight - 52);
    this.tooltip.style.left = `${Math.max(8, x)}px`;
    this.tooltip.style.top = `${Math.max(8, y)}px`;
  }

  hideTooltip(): void {
    this.tooltip.hidden = true;
  }
}
