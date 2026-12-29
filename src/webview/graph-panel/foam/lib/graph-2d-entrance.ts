/**
 * Runtime driver for the Bloom entrance (spec 221 T008): owns the per-frame
 * node poses and label/link fade factors while the renderer animates from the
 * collapsed hub pose to each node's current home target.
 */
import type { Graph2DNode } from "./graph-2d-data";
import type { BloomLayout, BloomPoint } from "./graph-2d-bloom";
import {
  bloomHaloProgress,
  bloomLinkAlpha,
  bloomNodePose,
  planBloomEntrance,
  type BloomEntrancePlan,
} from "./graph-2d-bloom";

export interface EntranceRenderState {
  nodeReveal: ReadonlyMap<string, number>;
  nodeLabel: ReadonlyMap<string, number>;
  linkAlpha: number;
  halo: { x: number; y: number; progress: number } | null;
}

export class BloomEntranceRunner {
  private currentPlan: BloomEntrancePlan | null = null;
  private active = false;
  private startTime = 0;
  private homes = new Map<string, BloomPoint>();
  private renderState: EntranceRenderState | null = null;

  get isActive(): boolean {
    return this.active;
  }

  get plan(): BloomEntrancePlan | null {
    return this.currentPlan;
  }

  get state(): EntranceRenderState | null {
    return this.renderState;
  }

  reset(): void {
    this.currentPlan = null;
    this.active = false;
    this.homes.clear();
    this.renderState = null;
  }

  start(
    nodes: readonly Graph2DNode[],
    layout: BloomLayout,
    endCamera: BloomPoint & { zoom: number },
    now = performance.now(),
  ): BloomEntrancePlan {
    const plan = planBloomEntrance(nodes, layout, endCamera);
    this.currentPlan = plan;
    this.active = true;
    this.startTime = now;
    this.homes.clear();
    for (const node of nodes) {
      this.homes.set(node.id, { x: node.x ?? 0, y: node.y ?? 0 });
      const item = plan.byId.get(node.id);
      if (!item) continue;
      node.x = item.sx;
      node.y = item.sy;
      node.vx = 0;
      node.vy = 0;
    }
    this.renderState = this.buildState(nodes, 0);
    return plan;
  }

  /** Advances the entrance; returns true while more frames are needed. */
  step(nodes: readonly Graph2DNode[], now = performance.now()): boolean {
    const plan = this.currentPlan;
    if (!this.active || !plan) return false;
    const elapsed = Math.max(0, now - this.startTime);
    if (elapsed >= plan.totalMs) {
      this.finish(nodes);
      return false;
    }
    for (const node of nodes) {
      const item = plan.byId.get(node.id);
      const home = this.homes.get(node.id);
      if (!item || !home) continue;
      const pose = bloomNodePose(item, home, elapsed);
      node.x = pose.x;
      node.y = pose.y;
    }
    this.renderState = this.buildState(nodes, elapsed);
    return true;
  }

  /** Snaps every node back to its home target and clears the entrance. */
  finish(nodes: readonly Graph2DNode[]): void {
    if (this.currentPlan) {
      for (const node of nodes) {
        const home = this.homes.get(node.id);
        if (!home) continue;
        node.x = home.x;
        node.y = home.y;
        node.vx = 0;
        node.vy = 0;
      }
    }
    this.active = false;
    this.renderState = null;
  }

  private buildState(
    nodes: readonly Graph2DNode[],
    elapsed: number,
  ): EntranceRenderState {
    const plan = this.currentPlan;
    const nodeReveal = new Map<string, number>();
    const nodeLabel = new Map<string, number>();
    for (const node of nodes) {
      const item = plan?.byId.get(node.id);
      const home = this.homes.get(node.id) ?? {
        x: node.x ?? 0,
        y: node.y ?? 0,
      };
      if (!item) {
        nodeReveal.set(node.id, 1);
        nodeLabel.set(node.id, 1);
        continue;
      }
      const pose = bloomNodePose(item, home, elapsed);
      nodeReveal.set(node.id, pose.reveal);
      nodeLabel.set(node.id, pose.label);
    }
    const haloProgress = bloomHaloProgress(elapsed);
    const haloPoint = plan?.halo;
    return {
      nodeReveal,
      nodeLabel,
      linkAlpha: plan ? bloomLinkAlpha(plan, elapsed) : 1,
      halo:
        haloPoint && haloProgress !== null
          ? { x: haloPoint.x, y: haloPoint.y, progress: haloProgress }
          : null,
    };
  }
}
