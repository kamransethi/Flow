/**
 * Alive spring drag layer for the 2D Bloom overview (spec 221 T012).
 * Nodes stay tethered to their settled home position (`homeX`/`homeY`) on a
 * damped spring; links pull neighbours along while dragging. The dropped node
 * adopts its drop point as its new home, neighbours return home, and the layer
 * reports inactive once settled so the engine can stop requesting frames.
 */
import type { Graph2DData, Graph2DNode } from "./graph-2d-data";

export const LIVE_KHOME = 36;
export const LIVE_KLINK = 32;
export const LIVE_DAMP = 10;
export const LIVE_EPS = 0.05;
const MAX_STEP_SECONDS = 0.034;

interface NodeState {
  node: Graph2DNode;
  vx: number;
  vy: number;
  ax: number;
  ay: number;
}

function homeOf(node: Graph2DNode): { x: number; y: number } {
  const x = Number.isFinite(node.homeX) ? node.homeX! : (node.x ?? 0);
  const y = Number.isFinite(node.homeY) ? node.homeY! : (node.y ?? 0);
  return { x, y };
}

export function captureNodeHomes(nodes: readonly Graph2DNode[]): void {
  for (const node of nodes) {
    node.homeX = node.x ?? 0;
    node.homeY = node.y ?? 0;
  }
}

/** Keep previously cached homes and snap those nodes back to them. */
export function restoreCachedHomes(nodes: readonly Graph2DNode[]): void {
  for (const node of nodes) {
    if (Number.isFinite(node.homeX) && Number.isFinite(node.homeY)) {
      node.x = node.homeX;
      node.y = node.homeY;
      node.vx = 0;
      node.vy = 0;
    } else {
      node.homeX = node.x ?? 0;
      node.homeY = node.y ?? 0;
    }
  }
}

export class Graph2DLiveDrag {
  private states: NodeState[] = [];
  private byId = new Map<string, NodeState>();
  private links: Graph2DData | null = null;
  private dragging: NodeState | null = null;
  private active = false;
  private lastTime = 0;

  configure(data: Graph2DData | null): void {
    this.states = [];
    this.byId.clear();
    this.dragging = null;
    this.active = false;
    this.lastTime = 0;
    for (const node of data?.nodes ?? []) {
      const state: NodeState = { node, vx: 0, vy: 0, ax: 0, ay: 0 };
      this.states.push(state);
      this.byId.set(node.id, state);
    }
    this.links = data;
  }

  get isActive(): boolean {
    return this.active;
  }

  get draggingNode(): Graph2DNode | null {
    return this.dragging?.node ?? null;
  }

  begin(node: Graph2DNode, now = performance.now()): void {
    let state = this.byId.get(node.id);
    if (!state) {
      state = { node, vx: 0, vy: 0, ax: 0, ay: 0 };
      this.byId.set(node.id, state);
      this.states.push(state);
    }
    if (!Number.isFinite(node.homeX) || !Number.isFinite(node.homeY)) {
      node.homeX = node.x ?? 0;
      node.homeY = node.y ?? 0;
    }
    state.vx = 0;
    state.vy = 0;
    this.dragging = state;
    this.active = true;
    this.lastTime = now;
  }

  move(node: Graph2DNode, x: number, y: number): void {
    node.x = x;
    node.y = y;
    const state = this.byId.get(node.id);
    if (state) {
      state.vx = 0;
      state.vy = 0;
    }
    this.active = true;
  }

  /** Drops the node: its current position becomes the new home. */
  end(node: Graph2DNode, now = performance.now()): void {
    if (this.dragging?.node === node) this.dragging = null;
    node.homeX = node.x ?? 0;
    node.homeY = node.y ?? 0;
    const state = this.byId.get(node.id);
    if (state) {
      state.vx = 0;
      state.vy = 0;
    }
    this.active = true;
    this.lastTime = now;
  }

  /** Advances the springs; returns true while frames are still needed. */
  step(now = performance.now()): boolean {
    if (!this.active) return false;
    const dt = Math.min(
      MAX_STEP_SECONDS,
      Math.max(0.0001, (now - (this.lastTime || now)) / 1000),
    );
    this.lastTime = now;
    const sub = dt / 2;
    this.substep(sub);
    this.substep(sub);
    if (this.dragging) return true;
    if (this.peak() < LIVE_EPS) {
      this.snapToHomes();
      this.active = false;
      return false;
    }
    return true;
  }

  /** Snaps every node to its home and stops the spring layer. */
  snapToHomes(): void {
    for (const state of this.states) {
      const home = homeOf(state.node);
      state.node.x = home.x;
      state.node.y = home.y;
      state.node.vx = 0;
      state.node.vy = 0;
      state.vx = 0;
      state.vy = 0;
    }
  }

  /**
   * Ends any drag, keeps the dragged node at its drop point as home, snaps
   * all non-dragged nodes home and stops (reduced motion / dispose).
   */
  settleImmediately(): void {
    if (this.dragging) {
      const { node } = this.dragging;
      node.homeX = node.x ?? 0;
      node.homeY = node.y ?? 0;
    }
    this.dragging = null;
    this.snapToHomes();
    this.active = false;
  }

  /** Cancels active spring motion and optionally snaps nodes home. */
  cancel(snap = true): void {
    if (snap) this.snapToHomes();
    this.dragging = null;
    this.active = false;
    this.lastTime = 0;
  }

  private substep(dt: number): void {
    const dragging = this.dragging?.node ?? null;
    for (const state of this.states) {
      if (state.node === dragging) {
        state.ax = 0;
        state.ay = 0;
        state.vx = 0;
        state.vy = 0;
        continue;
      }
      const home = homeOf(state.node);
      state.ax =
        -LIVE_KHOME * ((state.node.x ?? 0) - home.x) - LIVE_DAMP * state.vx;
      state.ay =
        -LIVE_KHOME * ((state.node.y ?? 0) - home.y) - LIVE_DAMP * state.vy;
    }
    const links = this.links;
    if (links) {
      for (const link of links.links) {
        const a = this.byId.get(link.sourceNode.id);
        const b = this.byId.get(link.targetNode.id);
        if (!a || !b) continue;
        const dx = (b.node.x ?? 0) - (a.node.x ?? 0);
        const dy = (b.node.y ?? 0) - (a.node.y ?? 0);
        const len = Math.hypot(dx, dy);
        if (len < 0.001) continue;
        const homeA = homeOf(a.node);
        const homeB = homeOf(b.node);
        const rest = Math.hypot(homeB.x - homeA.x, homeB.y - homeA.y) || 1;
        const force = (LIVE_KLINK * (len - rest)) / len;
        const fx = dx * force;
        const fy = dy * force;
        a.ax += fx;
        a.ay += fy;
        b.ax -= fx;
        b.ay -= fy;
      }
    }
    for (const state of this.states) {
      if (state.node === dragging) continue;
      state.vx += state.ax * dt;
      state.vy += state.ay * dt;
      state.node.x = (state.node.x ?? 0) + state.vx * dt;
      state.node.y = (state.node.y ?? 0) + state.vy * dt;
    }
  }

  private peak(): number {
    let peak = 0;
    for (const state of this.states) {
      const home = homeOf(state.node);
      const d =
        Math.abs((state.node.x ?? 0) - home.x) +
        Math.abs((state.node.y ?? 0) - home.y) +
        Math.abs(state.vx) +
        Math.abs(state.vy);
      if (d > peak) peak = d;
    }
    return peak;
  }
}
