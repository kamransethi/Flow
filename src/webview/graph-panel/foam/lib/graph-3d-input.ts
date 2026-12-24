/**
 * Pointer/keyboard interaction for the 3D graph: screen-space picking over
 * the projected node layout, hover tooltips, click vs orbit discrimination
 * and Escape handling.
 */
import type { NodeInfo } from "../protocol";
import type { GraphStates } from "./types";
import type { Graph3DLayout } from "./graph-3d-layout";
import type { Graph3DLabelLayer } from "./graph-3d-labels";

export interface PickContext {
  layout: Graph3DLayout;
  states: GraphStates | null;
  focusId: string | null;
  pv: number[];
  width: number;
  height: number;
  cssScale: number;
  sizeScale: number;
}

export interface Graph3DInputOptions {
  container: HTMLElement;
  domElement: HTMLElement;
  labels: Graph3DLabelLayer;
  getPickContext: () => PickContext | null;
  getNodeInfo: (id: string) => NodeInfo | undefined;
  cancelForPointer: () => boolean;
  isFlying: () => boolean;
  onHover: (id: string | null) => void;
  onNodeClick: (detail: { nodeId: string; append: boolean }) => void;
  onBackgroundClick: (detail: { append: boolean }) => void;
  onBackgroundRelease: () => void;
  onEscape: () => void;
  onPointerDown: () => void;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function projectPoint(
  ctx: PickContext,
  x: number,
  y: number,
  z: number,
): { x: number; y: number; w: number } | null {
  const e = ctx.pv;
  const w = e[3] * x + e[7] * y + e[11] * z + e[15];
  if (w <= 0.05) return null;
  const inv = 1 / w;
  const nx = (e[0] * x + e[4] * y + e[8] * z + e[12]) * inv;
  const ny = (e[1] * x + e[5] * y + e[9] * z + e[13]) * inv;
  return {
    x: (nx * 0.5 + 0.5) * ctx.width,
    y: (-ny * 0.5 + 0.5) * ctx.height,
    w,
  };
}

export class Graph3DInput {
  private pointerInside = false;
  private pointerDirty = false;
  private pointerX = 0;
  private pointerY = 0;
  private pointerHoverId: string | null = null;
  private pointerDown: {
    x: number;
    y: number;
    t: number;
    pointerId: number;
    append: boolean;
  } | null = null;

  constructor(private readonly opts: Graph3DInputOptions) {
    const el = opts.domElement;
    el.addEventListener("pointerdown", this.onPointerDown);
    el.addEventListener("pointerup", this.onPointerUp);
    el.addEventListener("pointercancel", this.onPointerCancel);
    el.addEventListener("pointermove", this.onPointerMove);
    el.addEventListener("pointerleave", this.onPointerLeave);
    window.addEventListener("keydown", this.onWindowKeyDown);
  }

  pointerHoveredId(): string | null {
    return this.pointerHoverId;
  }

  update(): void {
    if (!this.pointerDirty) return;
    this.pointerDirty = false;
    if (!this.pointerInside || this.opts.isFlying()) {
      this.setHover(null, 0, 0);
      return;
    }
    const id = this.pickNode(this.pointerX, this.pointerY);
    this.setHover(id, this.pointerX, this.pointerY);
  }

  private setHover(id: string | null, clientX: number, clientY: number): void {
    if (id === this.pointerHoverId) {
      if (id !== null) {
        const info = this.opts.getNodeInfo(id);
        if (info) this.opts.labels.showTooltip(info, clientX, clientY);
      }
      return;
    }
    this.pointerHoverId = id;
    this.opts.onHover(id);
    if (id === null) {
      this.opts.labels.hideTooltip();
    } else {
      const info = this.opts.getNodeInfo(id);
      if (info) this.opts.labels.showTooltip(info, clientX, clientY);
    }
  }

  private pickNode(clientX: number, clientY: number): string | null {
    const ctx = this.opts.getPickContext();
    if (!ctx) return null;
    const rect = this.opts.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const restrict =
      ctx.focusId !== null &&
      ctx.states?.nodeStates.get(ctx.focusId) === "highlighted";
    let best: string | null = null;
    let bestScore = Infinity;
    for (const node of ctx.layout.nodes) {
      if (restrict && ctx.states?.nodeStates.get(node.id) === "lessened") {
        continue;
      }
      const p = projectPoint(ctx, node.x, node.y, node.z);
      if (!p) continue;
      const sx = (p.x / ctx.width) * rect.width;
      const sy = (p.y / ctx.height) * rect.height;
      if (
        sx < -40 ||
        sx > rect.width + 40 ||
        sy < -40 ||
        sy > rect.height + 40
      ) {
        continue;
      }
      const dx = sx - px;
      const dy = sy - py;
      const d2 = dx * dx + dy * dy;
      const rpx = clamp(
        (node.radius * ctx.sizeScale * ctx.cssScale * 1.9) / p.w,
        9,
        26,
      );
      if (d2 > rpx * rpx) continue;
      const score = d2 / (rpx * rpx);
      if (score < bestScore) {
        bestScore = score;
        best = node.id;
      }
    }
    return best;
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.opts.onPointerDown();
    this.opts.container.focus?.({ preventScroll: true });
    if (!this.opts.cancelForPointer()) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    this.pointerDown = {
      x: event.clientX,
      y: event.clientY,
      t: performance.now(),
      pointerId: event.pointerId,
      append: event.shiftKey,
    };
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    const info = this.pointerDown;
    if (!info || info.pointerId !== event.pointerId) return;
    this.pointerDown = null;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const moved = Math.hypot(event.clientX - info.x, event.clientY - info.y);
    if (moved > 5 || performance.now() - info.t > 650 || this.opts.isFlying()) {
      return;
    }
    const id = this.pickNode(event.clientX, event.clientY);
    const append = info.append || event.shiftKey;
    if (id !== null) {
      this.opts.onNodeClick({ nodeId: id, append });
    } else {
      this.opts.onBackgroundClick({ append });
      if (!append) this.opts.onBackgroundRelease();
    }
  };

  private readonly onPointerCancel = (): void => {
    this.pointerDown = null;
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (event.pointerType === "touch") return;
    this.pointerX = event.clientX;
    this.pointerY = event.clientY;
    this.pointerInside = true;
    this.pointerDirty = true;
  };

  private readonly onPointerLeave = (): void => {
    this.pointerInside = false;
    this.pointerDirty = true;
  };

  private readonly onWindowKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable)
    ) {
      return;
    }
    this.opts.onEscape();
  };

  dispose(): void {
    const el = this.opts.domElement;
    el.removeEventListener("pointerdown", this.onPointerDown);
    el.removeEventListener("pointerup", this.onPointerUp);
    el.removeEventListener("pointercancel", this.onPointerCancel);
    el.removeEventListener("pointermove", this.onPointerMove);
    el.removeEventListener("pointerleave", this.onPointerLeave);
    window.removeEventListener("keydown", this.onWindowKeyDown);
  }
}
