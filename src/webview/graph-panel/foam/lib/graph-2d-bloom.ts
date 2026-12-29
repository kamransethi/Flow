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

export const BLOOM_START_ZOOM = 2.55;
export const BLOOM_ENTRANCE_DURATION_MS = 980;
export const BLOOM_CAMERA_DELAY_MS = 170;
export const BLOOM_CAMERA_MS = 1550;
export const BLOOM_LINK_DELAY_MS = 160;
export const BLOOM_LINK_MS = 950;
export const BLOOM_HALO_MS = 1150;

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

export interface BloomEntranceNodePlan {
  sx: number;
  sy: number;
  delay: number;
  duration: number;
}

export interface BloomEntrancePlan {
  byId: Map<string, BloomEntranceNodePlan>;
  startCamera: BloomPoint & { zoom: number };
  endCamera: BloomPoint & { zoom: number };
  cameraDelay: number;
  cameraMs: number;
  linkDelay: number;
  linkMs: number;
  halo: BloomPoint | null;
  totalMs: number;
}

export interface BloomEntrancePose {
  x: number;
  y: number;
  reveal: number;
  label: number;
}

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function easeOutCubic(t: number): number {
  const clamped = clamp01(t);
  return 1 - Math.pow(1 - clamped, 3);
}

export function smoothRange(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic Constellation Bloom entrance plan (spec 221 T008): every
 * cluster collapses on its folder hub (tags around the origin), folders bloom
 * in order of node count and the camera opens on the busiest folder before
 * pulling back to the fit view.
 */
export function planBloomEntrance(
  nodes: readonly Graph2DNode[],
  layout: BloomLayout,
  endCamera: BloomPoint & { zoom: number },
): BloomEntrancePlan {
  const sorted = [...nodes].sort((a, b) => a.id.localeCompare(b.id));
  const rank = new Map(layout.order.map((key, index) => [key, index]));
  const tally = new Map<string, number>();
  const byId = new Map<string, BloomEntranceNodePlan>();
  let totalMs = 0;

  for (const node of sorted) {
    const key =
      node.folderKey === TAG_FOLDER_KEY
        ? TAG_FOLDER_KEY
        : node.folderKey || ROOT_FOLDER_KEY;
    const index = tally.get(key) ?? 0;
    tally.set(key, index + 1);
    const angle = index * BLOOM_GOLDEN_ANGLE;
    let sx: number;
    let sy: number;
    let delay: number;
    if (key === TAG_FOLDER_KEY) {
      sx = layout.origin.x + Math.cos(angle) * 9;
      sy = layout.origin.y + Math.sin(angle) * 9;
      delay = 400 + index * 45;
    } else {
      const hub = layout.hubs.get(key) ?? layout.origin;
      const radius = 4 + (index % 4) * 3.2;
      sx = hub.x + Math.cos(angle) * radius;
      sy = hub.y + Math.sin(angle) * radius;
      delay = 180 + (rank.get(key) ?? layout.order.length) * 105 + index * 22;
    }
    byId.set(node.id, {
      sx,
      sy,
      delay,
      duration: BLOOM_ENTRANCE_DURATION_MS,
    });
    totalMs = Math.max(totalMs, delay + BLOOM_ENTRANCE_DURATION_MS);
  }

  const busiestKey = layout.order[0];
  const busiest =
    (busiestKey ? layout.hubs.get(busiestKey) : null) ?? layout.origin;
  totalMs = Math.max(
    totalMs,
    BLOOM_CAMERA_DELAY_MS + BLOOM_CAMERA_MS,
    BLOOM_LINK_DELAY_MS + BLOOM_LINK_MS,
  );

  return {
    byId,
    startCamera: {
      x: busiest.x,
      y: busiest.y,
      zoom: BLOOM_START_ZOOM,
    },
    endCamera: { x: endCamera.x, y: endCamera.y, zoom: endCamera.zoom },
    cameraDelay: BLOOM_CAMERA_DELAY_MS,
    cameraMs: BLOOM_CAMERA_MS,
    linkDelay: BLOOM_LINK_DELAY_MS,
    linkMs: BLOOM_LINK_MS,
    halo: busiestKey ? { x: busiest.x, y: busiest.y } : null,
    totalMs: totalMs + 40,
  };
}

export function bloomNodePose(
  item: BloomEntranceNodePlan,
  home: BloomPoint,
  elapsedMs: number,
): BloomEntrancePose {
  const t = clamp01((elapsedMs - item.delay) / Math.max(1, item.duration));
  const eased = easeOutCubic(t);
  return {
    x: item.sx + (home.x - item.sx) * eased,
    y: item.sy + (home.y - item.sy) * eased,
    reveal: smoothRange(0, 0.35, t),
    label: smoothRange(0.66, 1, t),
  };
}

export function bloomLinkAlpha(
  plan: BloomEntrancePlan,
  elapsedMs: number,
): number {
  const t = clamp01((elapsedMs - plan.linkDelay) / Math.max(1, plan.linkMs));
  return easeOutCubic(t);
}

export function bloomHaloProgress(elapsedMs: number): number | null {
  const t = clamp01(elapsedMs / BLOOM_HALO_MS);
  return t <= 0 || t >= 1 ? null : t;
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
