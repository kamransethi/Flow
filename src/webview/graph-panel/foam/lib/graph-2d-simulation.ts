/**
 * Deterministic d3-force layout wiring for the 2D graph (spec 221).
 * Links views use the Constellation Bloom targets; Folders keeps its
 * depth-ring force. The simulation timer stays stopped; rendering ticks on
 * demand.
 */
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type Force,
  type Simulation,
} from "d3-force";
import type { Graph2DData, Graph2DLink, Graph2DNode } from "./graph-2d-data";
import { TAG_FOLDER_KEY } from "./graph-2d-data";
import { createDepthForce, FOLDER_RING_SPACING } from "./folder-graph";
import {
  BLOOM_SEED,
  computeBloomLayout,
  gauss,
  mulberry32,
  seedBloomPositions,
  type BloomPoint,
} from "./graph-2d-bloom";
import type { Forces } from "./types";

export const SIMULATION_SEED = BLOOM_SEED;

/** Disconnected parts of Bloom graphs anchor harder so charge cannot fling them. */
export const BLOOM_ORPHAN_ANCHOR_MULTIPLIER = 12;

export type Graph2DLayoutMode = "depth" | "bloom";

/** Which layout a visible graph uses: Folders depth rings or Bloom. */
export function layoutModeFor(data: Graph2DData): Graph2DLayoutMode {
  return data.nodes.some(
    (node) => typeof node.info.properties.depth === "number",
  )
    ? "depth"
    : "bloom";
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Ticks that lay out a visible vault once before first paint. */
export function warmupTicksFor(nodeCount: number): number {
  if (nodeCount <= 400) return 180;
  if (nodeCount <= 1_500) return 60;
  return 24;
}

/**
 * Deterministic folder-cluster seed used by the Folders depth view. Existing
 * finite coordinates are preserved (filter changes keep prior positions);
 * new nodes are placed around their folder ring center, tags near the core,
 * missing notes with their linked source folder (assigned in buildGraph2DData).
 */
export function seedGraphPositions(
  nodes: readonly Graph2DNode[],
  seed = SIMULATION_SEED,
): void {
  const sorted = [...nodes].sort((a, b) => a.id.localeCompare(b.id));
  const folders = [
    ...new Set(
      sorted
        .map((n) => n.folderKey)
        .filter((key) => key && key !== TAG_FOLDER_KEY),
    ),
  ].sort();
  const centers = new Map<string, { x: number; y: number }>();
  const ringRadius = Math.max(150, Math.sqrt(Math.max(1, nodes.length)) * 17);
  folders.forEach((folder, index) => {
    const angle =
      (index / Math.max(1, folders.length)) * Math.PI * 2 - Math.PI / 2;
    centers.set(folder, {
      x: Math.cos(angle) * ringRadius,
      y: Math.sin(angle) * ringRadius,
    });
  });
  const spread = Math.max(24, Math.sqrt(Math.max(1, nodes.length)) * 2.2);
  const rng = mulberry32(seed);
  for (const node of sorted) {
    if (Number.isFinite(node.x) && Number.isFinite(node.y)) continue;
    if (node.folderKey === TAG_FOLDER_KEY) {
      node.x = Math.cos(node.index ?? 0) * 28 + (rng() - 0.5) * 12;
      node.y = Math.sin(node.index ?? 0) * 28 + (rng() - 0.5) * 12;
    } else {
      const center = centers.get(node.folderKey) ?? { x: 0, y: 0 };
      node.x = center.x + gauss(rng) * spread;
      node.y = center.y + gauss(rng) * spread;
    }
  }
}

/**
 * Nodes outside the graph's largest linked component (isolated notes, detached
 * clusters) get a stronger anchor so repulsion cannot fling them to the edge.
 */
export function disconnectedBloomNodes(data: Graph2DData): Set<string> {
  const seen = new Set<string>();
  const components: string[][] = [];
  for (const node of [...data.nodes].sort((a, b) => a.id.localeCompare(b.id))) {
    if (seen.has(node.id)) continue;
    const component: string[] = [];
    const queue = [node.id];
    seen.add(node.id);
    while (queue.length > 0) {
      const id = queue.pop()!;
      component.push(id);
      for (const link of data.adjacency.get(id) ?? []) {
        const other = link.sourceId === id ? link.targetId : link.sourceId;
        if (!seen.has(other)) {
          seen.add(other);
          queue.push(other);
        }
      }
    }
    components.push(component);
  }
  if (components.length <= 1) return new Set();
  let largest = components[0];
  for (const component of components) {
    if (component.length > largest.length) largest = component;
  }
  if (largest.length === 1) {
    return new Set(data.nodes.map((node) => node.id));
  }
  const largestIds = new Set(largest);
  return new Set(
    data.nodes.filter((node) => !largestIds.has(node.id)).map((n) => n.id),
  );
}

/**
 * Keeps isolated Bloom nodes inside the main component's settled bounds so an
 * unlinked note never drags the fit view away from the rest of the graph.
 * Multi-node detached components keep their own internal layout (their
 * stronger anchor already holds them) instead of being clamped node by node.
 */
export function clampDisconnectedToMainBounds(
  data: Graph2DData,
  disconnected: ReadonlySet<string>,
): void {
  if (disconnected.size === 0) return;
  const isolated = new Set<string>();
  for (const node of data.nodes) {
    if (!disconnected.has(node.id)) continue;
    const hasDetachedNeighbor = (data.adjacency.get(node.id) ?? []).some(
      (link) => {
        const other = link.sourceId === node.id ? link.targetId : link.sourceId;
        return other !== node.id && disconnected.has(other);
      },
    );
    if (!hasDetachedNeighbor) isolated.add(node.id);
  }
  if (isolated.size === 0) return;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of data.nodes) {
    if (disconnected.has(node.id)) continue;
    minX = Math.min(minX, (node.x ?? 0) - node.radius);
    minY = Math.min(minY, (node.y ?? 0) - node.radius);
    maxX = Math.max(maxX, (node.x ?? 0) + node.radius);
    maxY = Math.max(maxY, (node.y ?? 0) + node.radius);
  }
  if (!Number.isFinite(minX)) return;
  for (const node of data.nodes) {
    if (!isolated.has(node.id)) continue;
    const loX = Math.min(minX + node.radius, (minX + maxX) / 2);
    const hiX = Math.max(maxX - node.radius, (minX + maxX) / 2);
    const loY = Math.min(minY + node.radius, (minY + maxY) / 2);
    const hiY = Math.max(maxY - node.radius, (minY + maxY) / 2);
    node.x = clamp(node.x ?? 0, loX, hiX);
    node.y = clamp(node.y ?? 0, loY, hiY);
    node.vx = 0;
    node.vy = 0;
  }
}

/**
 * Gentle spring towards each node's deterministic Bloom target. Disconnected
 * nodes use a stronger spring so their folder-constellation home holds.
 */
export function createBloomClusterForce(
  strength: number,
  targets: ReadonlyMap<string, BloomPoint>,
  disconnected: ReadonlySet<string> = new Set(),
): Force<Graph2DNode, Graph2DLink> {
  let nodes: Graph2DNode[] = [];
  const force = ((alpha: number) => {
    for (const node of nodes) {
      const target = targets.get(node.id);
      if (!target) continue;
      const k = disconnected.has(node.id)
        ? strength * BLOOM_ORPHAN_ANCHOR_MULTIPLIER
        : strength;
      node.vx = (node.vx ?? 0) + (target.x - (node.x ?? 0)) * k * alpha;
      node.vy = (node.vy ?? 0) + (target.y - (node.y ?? 0)) * k * alpha;
    }
  }) as Force<Graph2DNode, Graph2DLink>;
  force.initialize = (next: Graph2DNode[]) => {
    nodes = next;
  };
  return force;
}

export interface Graph2DSimulationOptions {
  forces: Forces;
  depthOf?: (id: string) => number | undefined;
  seed?: number;
}

export interface Graph2DSimulationHandle {
  simulation: Simulation<Graph2DNode, Graph2DLink>;
  layout: Graph2DLayoutMode;
  updateForces(forces: Forces): void;
  reheat(alpha?: number, target?: number): void;
  release(): void;
  stop(): void;
}

/** Creates and warms the deterministic d3-force layout; the timer stays stopped. */
export function createGraph2DSimulation(
  data: Graph2DData,
  options: Graph2DSimulationOptions,
): Graph2DSimulationHandle {
  const seed = options.seed ?? SIMULATION_SEED;
  const depthMode = Boolean(options.depthOf);
  const forces = { ...options.forces };
  let bloomTargets: ReadonlyMap<string, BloomPoint> | null = null;
  let disconnected: ReadonlySet<string> = new Set();

  if (depthMode) {
    seedGraphPositions(data.nodes, seed);
  } else {
    const bloom = computeBloomLayout(data.nodes, seed);
    seedBloomPositions(data.nodes, seed, bloom);
    bloomTargets = bloom.targets;
    disconnected = disconnectedBloomNodes(data);
  }

  const collideRadius = (): number => Math.max(2, forces.collide * 4);
  const repelStrength = (): number => -Math.max(1, forces.repel) * 3.5;
  const damping = (): number => clamp(1 - forces.velocityDecay, 0.01, 0.99);

  const collide = forceCollide<Graph2DNode>()
    .radius((node) => node.radius + collideRadius())
    .iterations(1);
  const charge = forceManyBody<Graph2DNode>()
    .strength(repelStrength())
    .distanceMax(520);
  const link = forceLink<Graph2DNode, Graph2DLink>(data.links)
    .id((node) => node.id)
    .distance((edge) => (edge.isTagEdge ? 44 : forces.link || 30))
    .strength((edge) => (edge.isTagEdge ? 0.18 : 0.62));

  const simulation = forceSimulation<Graph2DNode, Graph2DLink>(data.nodes)
    .force("link", link)
    .force("charge", charge)
    .force("collide", collide)
    .velocityDecay(damping())
    .randomSource(mulberry32(seed))
    .stop();

  if (depthMode && options.depthOf) {
    const depthForce: Force<Graph2DNode, Graph2DLink> = createDepthForce(
      options.depthOf,
      FOLDER_RING_SPACING,
    );
    simulation.force("depth", depthForce);
    simulation
      .force("x", forceX<Graph2DNode>(0).strength(0.05))
      .force("y", forceY<Graph2DNode>(0).strength(0.055));
  } else if (bloomTargets) {
    simulation
      .force("center", forceCenter<Graph2DNode>(0, 0))
      .force(
        "cluster",
        createBloomClusterForce(0.05, bloomTargets, disconnected),
      );
  }

  if (!depthMode && disconnected.size > 0) {
    const keepBounded = (): void =>
      clampDisconnectedToMainBounds(data, disconnected);
    simulation.on("tick.bloomBounds", keepBounded);
  }
  const ticks = warmupTicksFor(data.nodes.length);
  for (let i = 0; i < ticks; i++) simulation.tick();
  if (!depthMode && disconnected.size > 0) {
    clampDisconnectedToMainBounds(data, disconnected);
  }
  simulation.alpha(0);

  return {
    simulation,
    layout: depthMode ? "depth" : "bloom",
    updateForces(next) {
      forces.collide = next.collide;
      forces.repel = next.repel;
      forces.link = next.link;
      forces.velocityDecay = next.velocityDecay;
      collide.radius((node) => node.radius + collideRadius());
      charge.strength(repelStrength());
      link.distance((edge) => (edge.isTagEdge ? 44 : forces.link || 30));
      simulation.velocityDecay(damping()).alpha(0.8).alphaTarget(0).restart();
    },
    reheat(alpha = 0.35, target = 0.12) {
      simulation.alpha(alpha).alphaTarget(target).restart();
    },
    release() {
      simulation.alphaTarget(0);
    },
    stop() {
      simulation.alphaTarget(0).stop();
    },
  };
}
