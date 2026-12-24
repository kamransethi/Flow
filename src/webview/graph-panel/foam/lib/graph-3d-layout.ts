/**
 * Cinematic 3D graph layout (spec 183). Pure math: real-folder constellations,
 * deterministic star positions, node sizing for large vaults, and focus-camera
 * framing. No DOM, Three.js or signals — the renderer consumes this output.
 */
import { GraphModelLink, type GraphModelNode } from "./types";
import type { VisibleGraph } from "./graph-view-model";
import { nodeTypeSizeScale } from "./graph-node-size";

export const GRAPH_3D_FOV = 44;
export const HALF_FOV_RAD = (GRAPH_3D_FOV * Math.PI) / 360;
export const MAX_3D_CONSTELLATIONS = 8;
export const ROOT_PATH_KEY = "root";
export const OTHER_FOLDERS_KEY = "dir:*";
export const OVERVIEW_PADDING = 0.95;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Constellation {
  key: string;
  label: string;
  ids: string[];
  count: number;
  /** Palette slot for the constellation haze; -1 uses the shared "other" colour. */
  colorIndex: number;
}

export interface LayoutNode {
  id: string;
  index: number;
  type: string;
  x: number;
  y: number;
  z: number;
  degree: number;
  isMissing: boolean;
  isTag: boolean;
  clusterIndex: number;
  /** Base sphere radius in world units at the default node-size setting. */
  radius: number;
  /** Base additive halo size in world units at the default node-size setting. */
  glowSize: number;
  /** Per-node halo alpha scale (lower for dense vaults). */
  baseIntensity: number;
}

export interface LayoutCluster {
  key: string;
  label: string;
  count: number;
  colorIndex: number;
  center: Vec3;
  radius: number;
}

export interface LayoutEdge {
  source: number;
  target: number;
  /** Tag membership / tag hierarchy edges are revealed only on focus. */
  isTagEdge: boolean;
  isMissingEdge: boolean;
  crossCluster: boolean;
}

export interface Graph3DLayout {
  nodes: LayoutNode[];
  byId: Map<string, number>;
  positions: Float32Array;
  adjacency: number[][];
  edges: LayoutEdge[];
  clusters: LayoutCluster[];
  fileCount: number;
  tagCount: number;
  missingCount: number;
  boundsCenter: Vec3;
  boundsRadius: number;
  markScale: number;
  /** Deterministic layout seed; exposed for tests/debug. */
  seed: number;
}

export interface FocusView {
  target: Vec3;
  direction: Vec3;
  distance: number;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(rng: () => number): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function len3(x: number, y: number, z: number): number {
  return Math.sqrt(x * x + y * y + z * z);
}

function filePart(nodeId: string): string | null {
  const sep = nodeId.lastIndexOf("::");
  if (sep === -1) return null;
  return nodeId.slice(sep + 2).replace(/\\/g, "/");
}

function directorySegments(nodeId: string): string[] | null {
  const rel = filePart(nodeId);
  if (rel === null) return null;
  const slash = rel.lastIndexOf("/");
  if (slash <= 0) return [];
  return rel.slice(0, slash).split("/").filter(Boolean);
}

function isFolderFileNode(node: GraphModelNode): boolean {
  if (node.type === "tag" || node.type === "placeholder") return false;
  return directorySegments(node.id) !== null;
}

function isMissingNode(node: GraphModelNode): boolean {
  return (
    node.type === "placeholder" ||
    node.properties.isMissing === true ||
    node.properties.isMissing === "true"
  );
}

/**
 * Real-workspace constellations (spec 183): choose the shallowest folder depth
 * that yields at least MAX_3D_CONSTELLATIONS groups; the busiest eight folders
 * get their own constellation and every remaining folder merges into "Other
 * folders". Missing notes join the constellation of a linked source note.
 */
export function computeConstellations(
  visibleGraph: VisibleGraph,
  maxConstellations = MAX_3D_CONSTELLATIONS,
): { constellations: Constellation[]; tags: string[] } {
  const nodes = visibleGraph.nodes.map((n) => visibleGraph.nodeInfo[n.id]);
  const tags: string[] = [];
  const fileIds: string[] = [];
  const missingIds: string[] = [];
  for (const node of nodes) {
    if (node.type === "tag") tags.push(node.id);
    else if (isMissingNode(node)) missingIds.push(node.id);
    else if (isFolderFileNode(node)) fileIds.push(node.id);
    else missingIds.push(node.id);
  }
  tags.sort((a, b) => a.localeCompare(b));
  fileIds.sort((a, b) => a.localeCompare(b));
  missingIds.sort((a, b) => a.localeCompare(b));

  const groupByExactFolder = (): Map<string, string[]> => {
    const groups = new Map<string, string[]>();
    for (const id of fileIds) {
      const segments = directorySegments(id);
      if (!segments) continue;
      const key = segments.length === 0 ? ROOT_PATH_KEY : segments.join("/");
      const list = groups.get(key);
      if (list) list.push(id);
      else groups.set(key, [id]);
    }
    return groups;
  };
  const ordered = [...groupByExactFolder().entries()].sort(
    (a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]),
  );
  const constellations: Constellation[] = [];
  const assigned = new Map<string, number>();
  ordered.slice(0, maxConstellations).forEach(([key, ids], i) => {
    ids.sort((a, b) => a.localeCompare(b));
    constellations.push({
      key,
      label: key === ROOT_PATH_KEY ? "Workspace root" : key,
      ids,
      count: ids.length,
      colorIndex: i,
    });
    for (const id of ids) assigned.set(id, i);
  });

  const remainder: string[] = [];
  for (const [, ids] of ordered.slice(maxConstellations)) {
    remainder.push(...ids);
  }
  if (remainder.length > 0) {
    remainder.sort((a, b) => a.localeCompare(b));
    constellations.push({
      key: OTHER_FOLDERS_KEY,
      label: "Other folders",
      ids: remainder,
      count: remainder.length,
      colorIndex: -1,
    });
    const index = constellations.length - 1;
    for (const id of remainder) assigned.set(id, index);
  }

  // Missing notes have no path of their own: place them beside a linked note.
  if (missingIds.length > 0) {
    const fallbackCluster = (): number => {
      if (constellations.length > 0) {
        let best = 0;
        for (let i = 1; i < constellations.length; i++) {
          if (constellations[i].count > constellations[best].count) best = i;
        }
        return best;
      }
      constellations.push({
        key: OTHER_FOLDERS_KEY,
        label: "Other notes",
        ids: [],
        count: 0,
        colorIndex: -1,
      });
      return 0;
    };
    for (const id of missingIds) {
      const info = visibleGraph.nodeInfo[id];
      let target = -1;
      for (const nb of info.neighbors) {
        const idx = assigned.get(nb);
        if (idx !== undefined) {
          target = idx;
          break;
        }
      }
      if (target < 0) target = fallbackCluster();
      const cl = constellations[target];
      cl.ids.push(id);
      cl.ids.sort((a, b) => a.localeCompare(b));
      cl.count++;
      assigned.set(id, target);
    }
  }

  return { constellations, tags };
}

function ringCenters(count: number, shellR: number): Vec3[] {
  if (count <= 1) return [{ x: 0, y: 0, z: 0 }];
  const centers: Vec3[] = [];
  const tilt = (40 * Math.PI) / 180;
  for (let i = 0; i < count; i++) {
    const theta = (i / count) * Math.PI * 2 + 0.3;
    const x = Math.cos(theta) * shellR * 1.12;
    const z0 = Math.sin(theta) * shellR;
    centers.push({
      x,
      y: -z0 * Math.sin(tilt),
      z: z0 * Math.cos(tilt),
    });
  }
  return centers;
}

/**
 * Compute the deterministic 3D layout for the current visible graph.
 * Tag nodes become a compact golden core; folder constellations form a tilted
 * ring around it. Positions never depend on link order or input ordering.
 */
export function computeGraph3DLayout(
  visibleGraph: VisibleGraph,
): Graph3DLayout {
  const { constellations, tags } = computeConstellations(visibleGraph);
  const sortedIds = visibleGraph.nodes
    .map((n) => n.id)
    .sort((a, b) => a.localeCompare(b));
  const orderIndex = new Map(sortedIds.map((id, i) => [id, i]));
  const clusterByNode = new Map<string, number>();
  constellations.forEach((cluster, ci) => {
    for (const id of cluster.ids) clusterByNode.set(id, ci);
  });
  const tagSet = new Set(tags);
  if (sortedIds.length === 0) return emptyLayout();

  const fileCount = sortedIds.filter((id) => !tagSet.has(id)).length;
  const tagCount = tags.length;
  const missingCount = sortedIds.filter((id) => {
    const info = visibleGraph.nodeInfo[id];
    return isMissingNode(info);
  }).length;

  const counts = constellations.map((c) => c.count);
  const clusterR = counts.map((c) => 10 + 21 * Math.cbrt(c / 500));
  const avgR =
    counts.length > 0
      ? counts.reduce((a, c, i) => a + c * clusterR[i], 0) /
        Math.max(
          1,
          counts.reduce((a, c) => a + c, 0),
        )
      : 0;
  const shellR = 4.8 * avgR;
  const centers = ringCenters(constellations.length, shellR);
  const singleCluster = constellations.length === 1;

  const positions = new Float32Array(sortedIds.length * 3);
  const seed = 0x51a7 + sortedIds.length * 7;
  const rng = mulberry32(seed);
  const clusters: LayoutCluster[] = constellations.map((c, i) => ({
    key: c.key,
    label: c.label,
    count: c.count,
    colorIndex: c.colorIndex,
    center: centers[i],
    radius: clusterR[i],
  }));

  const assignPosition = (
    id: string,
    x: number,
    y: number,
    z: number,
  ): void => {
    const index = orderIndex.get(id);
    if (index !== undefined) {
      positions[index * 3] = x;
      positions[index * 3 + 1] = y;
      positions[index * 3 + 2] = z;
    }
  };

  constellations.forEach((cluster, ci) => {
    const center = centers[ci];
    const cr = clusterR[ci];
    const count = cluster.ids.length;
    const bucketCount =
      count <= 1 ? 1 : Math.max(2, Math.min(6, Math.ceil(count / 420)));
    const folderMap = new Map<string, string[]>();
    for (const id of cluster.ids) {
      const info = visibleGraph.nodeInfo[id];
      const segments = isMissingNode(info) ? null : directorySegments(id);
      const key = segments
        ? segments.join("/") || ROOT_PATH_KEY
        : "__missing__";
      const list = folderMap.get(key);
      if (list) list.push(id);
      else folderMap.set(key, [id]);
    }
    const folders = [...folderMap.entries()].sort(
      (a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]),
    );
    const buckets: string[][] = Array.from({ length: bucketCount }, () => []);
    if (folders.length <= bucketCount) {
      folders.forEach(([, ids], i) => buckets[i].push(...ids));
    } else {
      folders.forEach(([, ids], i) => buckets[i % bucketCount].push(...ids));
    }
    buckets.forEach((ids) => ids.sort((a, b) => a.localeCompare(b)));

    const subCenters: Vec3[] = buckets.map((_, b) => {
      if (singleCluster) {
        const angle = (b / bucketCount) * Math.PI * 2 + 0.3;
        const r = cr * (bucketCount === 1 ? 0 : 0.72);
        return {
          x: Math.cos(angle) * r * 1.1,
          y: 0,
          z: Math.sin(angle) * r,
        };
      }
      const dir = { x: gauss(rng), y: gauss(rng), z: gauss(rng) };
      const l = len3(dir.x, dir.y, dir.z) || 1;
      dir.x /= l;
      dir.y /= l;
      dir.z /= l;
      const r = cr * 0.52 * Math.cbrt(rng());
      return { x: dir.x * r, y: dir.y * r, z: dir.z * r };
    });
    const sigma = cr * 0.185;
    buckets.forEach((ids, b) => {
      const sc = subCenters[b];
      for (const id of ids) {
        assignPosition(
          id,
          center.x + sc.x + gauss(rng) * sigma,
          center.y + sc.y + gauss(rng) * sigma,
          center.z + sc.z + gauss(rng) * sigma,
        );
      }
    });
  });

  const tagRadius =
    tagCount <= 8
      ? avgR * 0.95
      : avgR * clamp(0.95 * Math.cbrt(tagCount / 8), 0.95, 2.2);
  tags.forEach((id, ti) => {
    if (tagCount === 1) {
      assignPosition(id, 0, 0, 0);
      return;
    }
    const y = 1 - ((ti + 0.5) / tagCount) * 2;
    const rad = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = ti * 2.399963229728653;
    assignPosition(
      id,
      Math.cos(theta) * rad * tagRadius * 1.25 + (rng() - 0.5) * 3,
      y * tagRadius * 0.6 + (rng() - 0.5) * 3,
      Math.sin(theta) * rad * tagRadius + (rng() - 0.5) * 3,
    );
  });

  // Index nodes and build adjacency / edges.
  const byId = new Map<string, number>();
  const nodeInfos: GraphModelNode[] = [];
  sortedIds.forEach((id, i) => {
    byId.set(id, i);
    nodeInfos.push(visibleGraph.nodeInfo[id]);
  });
  const adjacency: number[][] = Array.from(
    { length: sortedIds.length },
    () => [],
  );
  const edges: LayoutEdge[] = [];
  const seenEdges = new Set<string>();
  for (const link of visibleGraph.links) {
    const sourceId = GraphModelLink.getNodeId(link.source);
    const targetId = GraphModelLink.getNodeId(link.target);
    const source = byId.get(sourceId);
    const target = byId.get(targetId);
    if (source === undefined || target === undefined || source === target)
      continue;
    const key = source < target ? `${source}:${target}` : `${target}:${source}`;
    if (seenEdges.has(key)) continue;
    seenEdges.add(key);
    const srcInfo = nodeInfos[source];
    const tgtInfo = nodeInfos[target];
    const isTagEdge = srcInfo.type === "tag" || tgtInfo.type === "tag";
    const isMissingEdge =
      !isTagEdge &&
      (link.isResolved === false ||
        isMissingNode(tgtInfo) ||
        isMissingNode(srcInfo));
    const clusterIndex = clusterByNode.get(sourceId);
    const targetCluster = clusterByNode.get(targetId);
    const crossCluster =
      clusterIndex !== undefined &&
      targetCluster !== undefined &&
      clusterIndex !== targetCluster;
    const e = edges.length;
    edges.push({ source, target, isTagEdge, isMissingEdge, crossCluster });
    adjacency[source].push(e);
    adjacency[target].push(e);
  }

  // Node sizing. Mark scale follows layout radius so on-screen orbs stay
  // consistent from a tiny vault to a 12,000-note one (spec 183).
  const markScale = clamp((avgR / 41) * 1.3, 1.0, 2.2);
  const intensityBase =
    fileCount >= 6000
      ? clamp(0.06 * Math.cbrt(12000 / fileCount), 0.025, 0.06)
      : fileCount >= 2500
        ? 0.18
        : 0.34;

  const nodes: LayoutNode[] = sortedIds.map((id, index) => {
    const info = nodeInfos[index];
    const degree = adjacency[index].length;
    const isTag = info.type === "tag";
    const isMissing = isMissingNode(info);
    const typeScale = nodeTypeSizeScale(info);
    const clusterIndex = clusterByNode.get(id) ?? -1;
    let radius: number;
    let glowSize: number;
    let baseIntensity: number;
    if (isTag) {
      radius =
        clamp(1.45 + Math.sqrt(degree) * 0.03, 1.45, 1.9) *
        markScale *
        typeScale;
      glowSize = radius * 6.5;
      baseIntensity = intensityBase * 1.4;
    } else if (isMissing) {
      radius = 0.8 * markScale * typeScale;
      glowSize = radius * 5.5;
      baseIntensity = intensityBase;
    } else {
      radius =
        (0.85 + Math.min(Math.sqrt(degree), 9) * 0.17) * markScale * typeScale;
      glowSize = radius * 3.4;
      baseIntensity = intensityBase;
    }
    return {
      id,
      index,
      type: info.type,
      x: positions[index * 3],
      y: positions[index * 3 + 1],
      z: positions[index * 3 + 2],
      degree,
      isMissing,
      isTag,
      clusterIndex,
      radius,
      glowSize,
      baseIntensity,
    };
  });

  // Bounds for overview fit.
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < nodes.length; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  const boundsCenter = {
    x: (minX + maxX) / 2,
    y: (minY + maxY) / 2,
    z: (minZ + maxZ) / 2,
  };
  let boundsRadius = 0;
  for (let i = 0; i < nodes.length; i++) {
    const d = len3(
      positions[i * 3] - boundsCenter.x,
      positions[i * 3 + 1] - boundsCenter.y,
      positions[i * 3 + 2] - boundsCenter.z,
    );
    if (d > boundsRadius) boundsRadius = d;
  }
  boundsRadius = Math.max(6, boundsRadius + 3);

  return {
    nodes,
    byId,
    positions,
    adjacency,
    edges,
    clusters,
    fileCount,
    tagCount,
    missingCount,
    boundsCenter,
    boundsRadius,
    markScale,
    seed,
  };
}

function emptyLayout(): Graph3DLayout {
  return {
    nodes: [],
    byId: new Map(),
    positions: new Float32Array(0),
    adjacency: [],
    edges: [],
    clusters: [],
    fileCount: 0,
    tagCount: 0,
    missingCount: 0,
    boundsCenter: { x: 0, y: 0, z: 0 },
    boundsRadius: 6,
    markScale: 0.5,
    seed: 0x51a7,
  };
}

/** Camera distance that frames a sphere of `radius` inside the viewport. */
export function fitDistance3D(
  radius: number,
  aspect: number,
  pad = OVERVIEW_PADDING,
): number {
  const hFov = 2 * Math.atan(Math.tan(HALF_FOV_RAD) * Math.max(0.1, aspect));
  const f = Math.min(2 * HALF_FOV_RAD, hFov);
  return (Math.max(0.001, radius) / Math.sin(f / 2)) * pad;
}

export function overviewDistance3D(
  layout: Graph3DLayout,
  aspect: number,
): number {
  return fitDistance3D(layout.boundsRadius, aspect, OVERVIEW_PADDING);
}

export function canonicalDirection3D(): Vec3 {
  const l = len3(0, 0.4, 1);
  return { x: 0, y: 0.4 / l, z: 1 / l };
}

/** Fits the local neighbourhood, picking a camera angle that spreads it out. */
export function computeFocusView3D(
  layout: Graph3DLayout,
  nodeId: string,
  currentDirection: Vec3,
  aspect: number,
): FocusView {
  const index = layout.byId.get(nodeId);
  if (index === undefined) {
    return {
      target: layout.boundsCenter,
      direction: currentDirection,
      distance: overviewDistance3D(layout, aspect),
    };
  }
  const node = layout.nodes[index];
  const target: Vec3 = { x: node.x, y: node.y, z: node.z };
  if (node.isTag) {
    return {
      target: { ...layout.boundsCenter },
      direction: currentDirection,
      distance: overviewDistance3D(layout, aspect) * 0.9,
    };
  }
  const local: Vec3[] = [];
  for (const e of layout.adjacency[index] ?? []) {
    const edge = layout.edges[e];
    const other = edge.source === index ? edge.target : edge.source;
    const o = layout.nodes[other];
    if (!o || o.isTag) continue;
    const off = { x: o.x - node.x, y: o.y - node.y, z: o.z - node.z };
    if (len3(off.x, off.y, off.z) <= 80) local.push(off);
  }
  if (local.length === 0) {
    return { target, direction: currentDirection, distance: 46 };
  }
  const dirLen =
    len3(currentDirection.x, currentDirection.y, currentDirection.z) || 1;
  const cur = {
    x: currentDirection.x / dirLen,
    y: currentDirection.y / dirLen,
    z: currentDirection.z / dirLen,
  };
  const az0 = Math.atan2(cur.x, cur.z);
  const el0 = Math.asin(clamp(cur.y, -1, 1));
  const pts: Vec3[] = [{ x: 0, y: 0, z: 0 }, ...local];
  const dyaws = [-0.5, -0.33, -0.16, 0, 0.16, 0.33, 0.5];
  const dels = [-0.3, -0.15, 0, 0.15, 0.3];
  let best: {
    score: number;
    direction: Vec3;
    maxX: number;
    maxY: number;
  } | null = null;
  for (const dy of dyaws) {
    for (const de of dels) {
      const el = clamp(el0 + de, -0.15, 1.15);
      const az = az0 + dy;
      const direction = {
        x: Math.cos(el) * Math.sin(az),
        y: Math.sin(el),
        z: Math.cos(el) * Math.cos(az),
      };
      const forward = {
        x: -direction.x,
        y: -direction.y,
        z: -direction.z,
      };
      let right = { x: -forward.z, y: 0, z: forward.x };
      const rl = len3(right.x, right.y, right.z);
      if (rl < 1e-6) right = { x: 1, y: 0, z: 0 };
      else {
        right.x /= rl;
        right.y /= rl;
        right.z /= rl;
      }
      const up = {
        x: right.y * forward.z - right.z * forward.y,
        y: right.z * forward.x - right.x * forward.z,
        z: right.x * forward.y - right.y * forward.x,
      };
      const ul = len3(up.x, up.y, up.z) || 1;
      up.x /= ul;
      up.y /= ul;
      up.z /= ul;
      const proj: Array<[number, number]> = [];
      let sumR = 0;
      let maxX = 0;
      let maxY = 0;
      for (const p of pts) {
        const x = p.x * right.x + p.y * right.y + p.z * right.z;
        const y = p.x * up.x + p.y * up.y + p.z * up.z;
        sumR += Math.hypot(x, y);
        if (Math.abs(x) > maxX) maxX = Math.abs(x);
        if (Math.abs(y) > maxY) maxY = Math.abs(y);
        proj.push([x, y]);
      }
      let minPair = Infinity;
      for (let i = 0; i < proj.length; i++) {
        for (let j = i + 1; j < proj.length; j++) {
          const d = Math.hypot(
            proj[i][0] - proj[j][0],
            proj[i][1] - proj[j][1],
          );
          if (d < minPair) minPair = d;
        }
      }
      const meanR = sumR / proj.length;
      const angle = Math.hypot(dy, de);
      const score = minPair + 0.2 * meanR - 0.06 * angle * meanR;
      if (!best || score > best.score) {
        best = { score, direction, maxX, maxY };
      }
    }
  }
  if (!best) return { target, direction: cur, distance: 46 };
  const tanHalf = Math.tan(HALF_FOV_RAD);
  const distY = best.maxY / (tanHalf * 0.64);
  const distX = best.maxX / (tanHalf * Math.max(0.5, aspect) * 0.72);
  const distance = clamp(Math.max(distY, distX, 34), 38, 120);
  return { target, direction: best.direction, distance };
}

/** Screen-space node coordinates for arrow-key navigation and picking tests. */
export interface ProjectedNode {
  id: string;
  x: number;
  y: number;
  visible: boolean;
}

export function projectLayoutNodes(
  layout: Graph3DLayout,
  viewProjection: number[],
  width: number,
  height: number,
): ProjectedNode[] {
  const e = viewProjection;
  const out: ProjectedNode[] = [];
  for (const node of layout.nodes) {
    const w = e[3] * node.x + e[7] * node.y + e[11] * node.z + e[15];
    if (w <= 0.05) {
      out.push({ id: node.id, x: -9999, y: -9999, visible: false });
      continue;
    }
    const inv = 1 / w;
    const nx = (e[0] * node.x + e[4] * node.y + e[8] * node.z + e[12]) * inv;
    const ny = (e[1] * node.x + e[5] * node.y + e[9] * node.z + e[13]) * inv;
    out.push({
      id: node.id,
      x: (nx * 0.5 + 0.5) * width,
      y: (-ny * 0.5 + 0.5) * height,
      visible: true,
    });
  }
  return out;
}
