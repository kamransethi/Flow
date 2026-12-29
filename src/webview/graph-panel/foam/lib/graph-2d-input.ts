/**
 * Pointer input controller for the 2D canvas engine (spec 221): node picking,
 * pan/zoom, drag handoff, pointer capture and hover tooltip emission.
 */
import type { NodeInfo } from "../protocol";
import {
  graphToScreen,
  type Graph2DCameraState,
  type CameraViewport,
} from "./graph-2d-camera";
import {
  graph2DScreenRadius,
  type Graph2DData,
  type Graph2DNode,
} from "./graph-2d-data";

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

export interface Graph2DInputHost {
  canvas: HTMLCanvasElement;
  container: HTMLElement;
  getData(): Graph2DData | null;
  getCameraState(): Graph2DCameraState;
  getViewport(): CameraViewport;
  setCameraState(next: Graph2DCameraState): void;
  cancelCamera(): void;
  settleEntranceForGesture(): void;
  isReducedMotion(): boolean;
  requestRender(): void;
  markLabelsDirty(): void;
  showTooltip(info: NodeInfo, clientX: number, clientY: number): void;
  hideTooltip(): void;
  setPointerHover(id: string | null): void;
  emitHover(id: string | null): void;
  onNodeClick(detail: { nodeId: string; append: boolean }): void;
  onBackgroundClick(detail: { append: boolean }): void;
  beginNodeDrag(node: Graph2DNode): void;
  moveNodeDrag(node: Graph2DNode, x: number, y: number): void;
  endNodeDrag(node: Graph2DNode): void;
  zoomAtScreen(local: { x: number; y: number }, factor: number): void;
}

export class Graph2DInputController {
  private drag: DragState | null = null;

  constructor(private readonly host: Graph2DInputHost) {
    const canvas = host.canvas;
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerCancel);
    canvas.addEventListener("pointerleave", this.onPointerLeave);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
  }

  get pointerHoverId(): string | null {
    return this.hoverId;
  }

  dispose(): void {
    const canvas = this.host.canvas;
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
  }

  private hoverId: string | null = null;

  private localPoint(
    clientX: number,
    clientY: number,
  ): { x: number; y: number } {
    const rect = this.host.canvas.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  private pickNode(clientX: number, clientY: number): Graph2DNode | null {
    const data = this.host.getData();
    if (!data) return null;
    const local = this.localPoint(clientX, clientY);
    const camera = this.host.getCameraState();
    const viewport = this.host.getViewport();
    let best: Graph2DNode | null = null;
    let bestScore = Infinity;
    for (const node of data.nodes) {
      const screen = graphToScreen(
        camera,
        { x: node.x ?? 0, y: node.y ?? 0 },
        viewport,
      );
      if (
        screen.x < -40 ||
        screen.x > viewport.width + 40 ||
        screen.y < -40 ||
        screen.y > viewport.height + 40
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

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    const data = this.host.getData();
    if (!data) return;
    this.host.container.focus({ preventScroll: true });
    const hit = this.pickNode(event.clientX, event.clientY);
    this.host.settleEntranceForGesture();
    this.host.cancelCamera();
    const camera = this.host.getCameraState();
    this.drag = {
      pointerId: event.pointerId,
      mode: hit ? "node" : "pan",
      node: hit,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startCamX: camera.x,
      startCamY: camera.y,
      startNodeX: hit?.x ?? 0,
      startNodeY: hit?.y ?? 0,
      moved: false,
    };
    if (hit) {
      this.host.beginNodeDrag(hit);
      this.host.markLabelsDirty();
      this.host.requestRender();
    }
    try {
      this.host.canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture can fail for synthetic events.
    }
    this.host.canvas.style.cursor = "grabbing";
    event.preventDefault();
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    const drag = this.drag;
    if (drag) {
      const dx = event.clientX - drag.startClientX;
      const dy = event.clientY - drag.startClientY;
      if (!drag.moved && Math.hypot(dx, dy) > 4) drag.moved = true;
      const camera = this.host.getCameraState();
      if (drag.mode === "node" && drag.node) {
        const nx = drag.startNodeX + dx / camera.zoom;
        const ny = drag.startNodeY + dy / camera.zoom;
        this.host.moveNodeDrag(drag.node, nx, ny);
        this.host.markLabelsDirty();
        this.host.requestRender();
      } else if (drag.mode === "pan") {
        this.host.setCameraState({
          x: drag.startCamX - dx / camera.zoom,
          y: drag.startCamY - dy / camera.zoom,
          zoom: camera.zoom,
        });
      }
      return;
    }
    const hit = this.pickNode(event.clientX, event.clientY);
    this.host.canvas.style.cursor = hit ? "pointer" : "grab";
    if (hit) {
      this.hoverId = hit.id;
      this.host.setPointerHover(hit.id);
      this.host.showTooltip(hit.info, event.clientX, event.clientY);
      this.host.emitHover(hit.id);
    } else {
      this.hoverId = null;
      this.host.setPointerHover(null);
      this.host.hideTooltip();
      this.host.emitHover(null);
    }
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    this.host.canvas.style.cursor = "grab";
    try {
      this.host.canvas.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture may already be gone.
    }
    if (drag.mode === "node" && drag.node) {
      this.host.endNodeDrag(drag.node);
      if (!drag.moved) {
        drag.node.fx = undefined;
        drag.node.fy = undefined;
        this.host.onNodeClick({
          nodeId: drag.node.id,
          append: event.shiftKey,
        });
      }
    } else if (!drag.moved) {
      this.host.onBackgroundClick({ append: event.shiftKey });
    }
    this.host.markLabelsDirty();
    this.host.requestRender();
  };

  private readonly onPointerCancel = (_event: PointerEvent): void => {
    const drag = this.drag;
    if (!drag) return;
    if (drag.mode === "node" && drag.node) {
      this.host.endNodeDrag(drag.node);
    }
    try {
      this.host.canvas.releasePointerCapture(drag.pointerId);
    } catch {
      // Pointer capture may already be gone.
    }
    this.drag = null;
    this.host.canvas.style.cursor = "grab";
  };

  private readonly onPointerLeave = (): void => {
    if (this.drag) return;
    this.hoverId = null;
    this.host.setPointerHover(null);
    this.host.hideTooltip();
    this.host.emitHover(null);
  };

  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    this.host.settleEntranceForGesture();
    const local = this.localPoint(event.clientX, event.clientY);
    const factor = Math.exp(-event.deltaY * 0.0014);
    this.host.zoomAtScreen(local, factor);
    this.host.requestRender();
  };
}
