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
  type LabelBox,
  type LabelCandidate,
} from "./label-selection";
import {
  getNodeLabelColor,
  getNodeLabelText,
  paletteOf,
  tooltipMeta,
} from "./colors";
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
  /** Camera zoom at which the whole graph fits the viewport (zoom-mode anchor). */
  fitZoom?: number;
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

/** Non-focused labels drawn in the 2D overview (spec 221 T013). */
export const MAX_NON_FOCUSED_LABELS_2D = 64;

interface DrawCandidate extends LabelCandidate {
  node: Graph2DNode;
  state: "regular" | "highlighted" | "lessened";
  text: string;
  textWidth: number;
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
    const focus = new Set(focusIds);
    for (const id of hoverIds) focus.add(id);
    let keyboardFocusActive = false;
    if (input.keyboardFocusId) {
      const exists = nodes.some((n) => n.id === input.keyboardFocusId);
      if (exists) {
        focus.add(input.keyboardFocusId);
        keyboardFocusActive = true;
      }
    }
    const focusActive =
      focusIds.size > 0 || hoverIds.size > 0 || keyboardFocusActive;
    const selectedIds = new Set<string>();
    for (const id of focus) if (!hoverIds.has(id)) selectedIds.add(id);

    const candidates: DrawCandidate[] = [];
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
      const gap = 4;
      const labelHeight = fontSize + 2;
      const boxes: LabelBox[] = [
        {
          x: screen.x - textWidth / 2,
          y: screen.y + radiusPx + gap,
          width: textWidth,
          height: labelHeight,
        },
        {
          x: screen.x - textWidth / 2,
          y: screen.y - radiusPx - gap - labelHeight,
          width: textWidth,
          height: labelHeight,
        },
        {
          x: screen.x + radiusPx + 6,
          y: screen.y - labelHeight / 2,
          width: textWidth,
          height: labelHeight,
        },
        {
          x: screen.x - radiusPx - 6 - textWidth,
          y: screen.y - labelHeight / 2,
          width: textWidth,
          height: labelHeight,
        },
      ].filter(
        (box) =>
          box.x + box.width > 0 &&
          box.x < viewport.width &&
          box.y + box.height > 0 &&
          box.y < viewport.height,
      );
      if (boxes.length === 0) continue;
      const primary = boxes[0];
      const state = states?.nodeStates.get(node.id) ?? "regular";
      candidates.push({
        id: node.id,
        node,
        state,
        text,
        degree: node.degree,
        tag: node.info.type === "tag",
        // Overview labels keep notes readable first; tags/missing yield.
        kindRank: node.info.type === "note" ? 3 : 2,
        x: primary.x,
        y: primary.y,
        width: primary.width,
        height: primary.height,
        boxes,
        textWidth,
      });
    }

    const entranceActive = input.entrance != null;
    const fade = typeof input.labels === "object" ? input.labels.fade : 0;
    const fitZoom = input.fitZoom ?? camera.zoom;
    const zoomThreshold = fitZoom * 0.75 * Math.pow(2, -fade / 2);
    const zoomRamp = Math.max(0.01, fitZoom * 0.25);
    const zoomOpacity =
      input.labelMode === "zoom" && !entranceActive
        ? clamp((zoom - zoomThreshold) / zoomRamp, 0, 1)
        : 1;
    const selectionMode = focusActive
      ? "hover"
      : input.labelMode === "zoom" && entranceActive
        ? "always"
        : input.labelMode;
    const pickedBoxes = new Map<string, LabelBox>();
    const picked = selectLabels({
      mode: selectionMode,
      zoom,
      zoomThreshold: selectionMode === "zoom" ? zoomThreshold : undefined,
      focusIds: focus,
      neighborIds,
      hoverIds,
      selectedIds,
      maxNonFocused: MAX_NON_FOCUSED_LABELS_2D,
      nodes: candidates,
      pickedBoxes,
    });

    const visible = candidates.filter((c) => picked.has(c.id));
    // Focused pills draw on top of regular labels.
    visible.sort((a, b) => {
      const fa = focus.has(a.id) ? 1 : 0;
      const fb = focus.has(b.id) ? 1 : 0;
      return fa - fb;
    });

    for (const cand of visible) {
      const { node, state, text } = cand;
      const missing = isMissingNode(node.info);
      const baseOpacity =
        input.labelMode === "zoom" &&
        !entranceActive &&
        !focusActive &&
        state !== "highlighted"
          ? zoomOpacity
          : 1;
      const opacity =
        baseOpacity * (input.entrance?.nodeLabel.get(node.id) ?? 1);
      if (opacity <= 0.02) continue;
      const color = getNodeLabelColor(state, opacity, style, missing);
      const colorCss = color.toString();
      const bold = state === "highlighted";
      const box = pickedBoxes.get(node.id) ?? cand;
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      ctx.save();
      if (bold) {
        const padX = 8;
        const pillHeight = fontSize + 7;
        const pillX = cx - cand.textWidth / 2 - padX;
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
        ctx.fillText(text, cx, cy + 0.5);
      } else {
        ctx.globalAlpha = Math.max(0.05, opacity);
        ctx.font = `${missing ? "italic " : ""}${fontSize}px ${family}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineWidth = 3;
        ctx.strokeStyle = background.copy({ opacity: 0.82 }).toString();
        ctx.strokeText(text, cx, cy + 0.5);
        ctx.fillStyle = color.copy({ opacity: 1 }).toString();
        ctx.fillText(text, cx, cy + 0.5);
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
