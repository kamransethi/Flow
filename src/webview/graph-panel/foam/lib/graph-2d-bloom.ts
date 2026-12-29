/**
 * Constellation Bloom layout (spec 221): folder hubs sit on a ring ordered by
 * node count, notes cluster near their folder hub, tags gather around the
 * central hub, and every position comes from a deterministic seed.
 */
import type { Graph2DNode } from "./graph-2d-data";
import { ROOT_FOLDER_KEY, TAG_FOLDER_KEY } from "./graph-2d-data";

export const BLOOM_SEED = 76;
export const BLOOM_GOLDEN_ANGLE = 2.399;
export const BLOOM_MAX_RING_RADIUS = 320;
export const BLOOM_MIN_RING_RADIUS = 140;

export interface BloomPoint {
  x: number;
  y: number;
}

export interface BloomHub extends BloomPoint {
  key: string;
  count: number;
}

export interface BloomLayout {
  seed: number;
  origin: BloomPoint;
  ringRadius: number;
  /** Folder keys, busiest first (ties broken by key). */
  order: string[];
  hubs: Map<string, BloomHub>;
  /** Deterministic home target for every node id. */
  targets: Map<string, BloomPoint>;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gauss(rng: () => number): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Ring radius grows with the vault but stays bounded for readability. */
export function bloomRingRadius(nodeCount: number): number {
  const raw = Math.sqrt(Math.max(1, nodeCount)) * 26;
  return clamp(raw, BLOOM_MIN_RING_RADIUS, BLOOM_MAX_RING_RADIUS);
}

function folderKeyFor(node: Graph2DNode): string {
  if (node.folderKey === TAG_FOLDER_KEY) return TAG_FOLDER_KEY;
  return node.folderKey || ROOT_FOLDER_KEY;
}

/**
 * Deterministic Bloom targets. Folder hubs are ordered by their node count
 * (descending, then by key) around the origin ring; each folder's notes sit
 * on small rings around its hub; tags sit on a small ring at the centre.
 */
export function computeBloomLayout(
  nodes: readonly Graph2DNode[],
  seed = BLOOM_SEED,
): BloomLayout {
  const sorted = [...nodes].sort((a, b) => a.id.localeCompare(b.id));
  const counts = new Map<string, number>();
  for (const node of sorted) {
    const key = folderKeyFor(node);
    if (key === TAG_FOLDER_KEY) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const order = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([key]) => key);
  const ringRadius = bloomRingRadius(
    sorted.filter((node) => folderKeyFor(node) !== TAG_FOLDER_KEY).length,
  );
  const hubs = new Map<string, BloomHub>();
  order.forEach((key, index) => {
    const angle =
      order.length > 0
        ? -Math.PI / 2 + (index * Math.PI * 2) / order.length
        : 0;
    hubs.set(key, {
      key,
      count: counts.get(key) ?? 0,
      x: Math.cos(angle) * ringRadius,
      y: Math.sin(angle) * ringRadius,
    });
  });

  const rng = mulberry32(seed);
  const targets = new Map<string, BloomPoint>();
  const tagNodes = sorted.filter(
    (node) => folderKeyFor(node) === TAG_FOLDER_KEY,
  );
  tagNodes.forEach((node, index) => {
    const angle = index * BLOOM_GOLDEN_ANGLE + (rng() - 0.5) * 0.35;
    const radius = 8 + (index % 3) * 5 + rng() * 3;
    targets.set(node.id, {
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
    });
  });

  order.forEach((key, folderIndex) => {
    const hub = hubs.get(key)!;
    const members = sorted.filter((node) => folderKeyFor(node) === key);
    members.forEach((node, index) => {
      const angle =
        folderIndex * 0.9 +
        (index / Math.max(1, members.length)) * Math.PI * 2 +
        (rng() - 0.5) * 0.25;
      const radius = 15 + (index % 3) * 11 + rng() * 5;
      targets.set(node.id, {
        x: hub.x + Math.cos(angle) * radius,
        y: hub.y + Math.sin(angle) * radius,
      });
    });
  });

  return {
    seed,
    origin: { x: 0, y: 0 },
    ringRadius,
    order,
    hubs,
    targets,
  };
}

/**
 * Seeds fresh nodes around their Bloom targets with seeded jitter. Existing
 * finite coordinates are preserved so filter changes keep prior positions.
 */
export function seedBloomPositions(
  nodes: readonly Graph2DNode[],
  seed = BLOOM_SEED,
  layout = computeBloomLayout(nodes, seed),
): void {
  const sorted = [...nodes].sort((a, b) => a.id.localeCompare(b.id));
  const rng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
  const spread = Math.max(3, Math.sqrt(Math.max(1, nodes.length)) * 0.9);
  for (const node of sorted) {
    if (Number.isFinite(node.x) && Number.isFinite(node.y)) continue;
    const target = layout.targets.get(node.id);
    if (!target) continue;
    node.x = target.x + gauss(rng) * spread;
    node.y = target.y + gauss(rng) * spread;
    node.vx = 0;
    node.vy = 0;
  }
}
