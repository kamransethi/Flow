/**
 * Which nodes get a label (spec 143). One pure strategy shared by the 2D and
 * 3D canvases: a mode picks the candidates, then collision culling drops the
 * labels that would overlap a more important one.
 */
import type { GraphLabelMode } from "../../../../shared/messageTypes";
import type { GraphStates } from "./types";

/** A node's label box in screen pixels (x, y = top-left) and its degree. */
export interface LabelCandidate {
  id: string;
  degree: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SelectLabelsInput {
  mode: GraphLabelMode;
  /** Current zoom (2D global scale). Only the `zoom` mode reads it. */
  zoom: number;
  /** Hovered and selected nodes: always labelled, never culled. */
  focusIds: ReadonlySet<string>;
  /** Neighbours of the focus; labelled in `hover` mode (others cull against them). */
  neighborIds: ReadonlySet<string>;
  nodes: readonly LabelCandidate[];
  /** Screen boxes (nodes, chrome) labels should not cover. */
  avoid?: readonly LabelBox[];
  /** Zoom at which `zoom` mode starts labelling. Default {@link ZOOM_LABEL_THRESHOLD}. */
  zoomThreshold?: number;
}

export interface LabelBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Zoom at which `zoom` mode starts labelling, matching the 2D fade ramp start. */
export const ZOOM_LABEL_THRESHOLD = 1.2;

const overlaps = (a: LabelCandidate, b: LabelCandidate): boolean =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

/** Uniform grid so each label only tests the few already placed near it. */
class PlacedGrid {
  private readonly cells = new Map<string, LabelCandidate[]>();
  constructor(private readonly size: number) {}

  private keys(box: LabelCandidate): string[] {
    const out: string[] = [];
    const x0 = Math.floor(box.x / this.size);
    const x1 = Math.floor((box.x + box.width) / this.size);
    const y0 = Math.floor(box.y / this.size);
    const y1 = Math.floor((box.y + box.height) / this.size);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) out.push(`${cx},${cy}`);
    }
    return out;
  }

  collides(box: LabelCandidate): boolean {
    for (const key of this.keys(box)) {
      const bucket = this.cells.get(key);
      if (bucket?.some((placed) => overlaps(placed, box))) return true;
    }
    return false;
  }

  add(box: LabelCandidate): void {
    for (const key of this.keys(box)) {
      const bucket = this.cells.get(key);
      if (bucket) bucket.push(box);
      else this.cells.set(key, [box]);
    }
  }
}

function isCandidate(
  node: LabelCandidate,
  { mode, zoom, focusIds, neighborIds, zoomThreshold }: SelectLabelsInput,
): boolean {
  if (focusIds.has(node.id)) return true;
  switch (mode) {
    case "always":
      return true;
    case "hover":
      return neighborIds.has(node.id);
    case "zoom":
      return zoom > (zoomThreshold ?? ZOOM_LABEL_THRESHOLD);
  }
}

export function selectLabels(input: SelectLabelsInput): Set<string> {
  const picked = new Set<string>();
  const candidates = input.nodes.filter((n) => isCandidate(n, input));
  if (candidates.length === 0) return picked;

  // Focused nodes first, then by descending degree, ties by id: the result
  // does not depend on input order.
  candidates.sort((a, b) => {
    const fa = input.focusIds.has(a.id) ? 1 : 0;
    const fb = input.focusIds.has(b.id) ? 1 : 0;
    if (fa !== fb) return fb - fa;
    if (a.degree !== b.degree) return b.degree - a.degree;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  let cell = 16;
  for (const c of candidates) cell = Math.max(cell, c.width, c.height);
  for (const box of input.avoid ?? []) {
    cell = Math.max(cell, box.width, box.height);
  }
  const grid = new PlacedGrid(cell);
  (input.avoid ?? []).forEach((box, i) => {
    grid.add({
      id: `__avoid_${i}`,
      degree: 0,
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
    });
  });
  for (const node of candidates) {
    const focused = input.focusIds.has(node.id);
    if (!focused && grid.collides(node)) continue;
    grid.add(node);
    picked.add(node.id);
  }
  return picked;
}

const focusSetCache = new WeakMap<
  GraphStates,
  { focusIds: Set<string>; neighborIds: Set<string> }
>();

/**
 * Focus and neighbour ids from the render states: highlighted nodes are the
 * focus; while something is highlighted, the "regular" nodes are its
 * neighbours (everything else is "lessened"). With nothing highlighted both
 * sets are empty. Memoised per states object.
 */
export function labelFocusSets(states: GraphStates | null): {
  focusIds: Set<string>;
  neighborIds: Set<string>;
} {
  if (!states) return { focusIds: new Set(), neighborIds: new Set() };
  const cached = focusSetCache.get(states);
  if (cached) return cached;
  const focusIds = new Set<string>();
  const regular = new Set<string>();
  for (const [id, state] of states.nodeStates) {
    if (state === "highlighted") focusIds.add(id);
    else if (state === "regular") regular.add(id);
  }
  const result = {
    focusIds,
    neighborIds: focusIds.size > 0 ? regular : new Set<string>(),
  };
  focusSetCache.set(states, result);
  return result;
}
