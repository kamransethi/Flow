/**
 * Local graph (spec 143): the current note plus its neighbours within N hops.
 * Hops are undirected and de-duplicated. Pure; the Inspector renders it with
 * the shared 2D painter.
 */
export interface LocalGraphInput {
  nodes: ReadonlyArray<{ id: string }>;
  links: ReadonlyArray<{ source: unknown; target: unknown }>;
}

export interface LocalGraphLink {
  source: string;
  target: string;
}

export interface LocalGraph {
  nodeIds: Set<string>;
  links: LocalGraphLink[];
}

const idOf = (end: unknown): string =>
  typeof end === "object" && end !== null
    ? String((end as { id: unknown }).id)
    : String(end);

export function computeLocalGraph(
  graph: LocalGraphInput,
  currentId: string,
  hops: number,
): LocalGraph {
  const known = new Set(graph.nodes.map((n) => n.id));
  if (!known.has(currentId)) return { nodeIds: new Set(), links: [] };

  const adjacency = new Map<string, Set<string>>();
  const link = (a: string, b: string): void => {
    let set = adjacency.get(a);
    if (!set) adjacency.set(a, (set = new Set()));
    set.add(b);
  };
  for (const l of graph.links) {
    const a = idOf(l.source);
    const b = idOf(l.target);
    if (!known.has(a) || !known.has(b)) continue;
    link(a, b);
    link(b, a);
  }

  const nodeIds = new Set([currentId]);
  let frontier = [currentId];
  for (let hop = 0; hop < hops && frontier.length > 0; hop++) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const other of adjacency.get(id) ?? []) {
        if (nodeIds.has(other)) continue;
        nodeIds.add(other);
        next.push(other);
      }
    }
    frontier = next;
  }

  const seen = new Set<string>();
  const links: LocalGraphLink[] = [];
  for (const l of graph.links) {
    const source = idOf(l.source);
    const target = idOf(l.target);
    if (!nodeIds.has(source) || !nodeIds.has(target)) continue;
    const key = `${source}->${target}`;
    if (seen.has(key)) continue;
    seen.add(key);
    links.push({ source, target });
  }
  return { nodeIds, links };
}

export interface Point {
  x: number;
  y: number;
}

/**
 * A deterministic radial layout for a small local graph: the current note at
 * the centre, each further hop on its own ring, evenly spaced. Ring order
 * follows `nodeIds` iteration order (id-sorted for stable output). Needs no
 * simulation, so the Inspector draws it once with no animation.
 */
export function radialLayout(
  graph: LocalGraph,
  currentId: string,
  size: { width: number; height: number },
): Map<string, Point> {
  const positions = new Map<string, Point>();
  if (!graph.nodeIds.has(currentId)) return positions;
  const cx = size.width / 2;
  const cy = size.height / 2;

  const adjacency = new Map<string, string[]>();
  const add = (a: string, b: string): void => {
    const list = adjacency.get(a);
    if (list) list.push(b);
    else adjacency.set(a, [b]);
  };
  for (const l of graph.links) {
    add(l.source, l.target);
    add(l.target, l.source);
  }

  const layers: string[][] = [[currentId]];
  const seen = new Set([currentId]);
  while (true) {
    const next: string[] = [];
    for (const id of layers[layers.length - 1]) {
      for (const other of adjacency.get(id) ?? []) {
        if (seen.has(other)) continue;
        seen.add(other);
        next.push(other);
      }
    }
    if (next.length === 0) break;
    layers.push(next.sort());
  }

  positions.set(currentId, { x: cx, y: cy });
  const maxRadius = Math.max(Math.min(cx, cy) - 28, 20);
  const step = maxRadius / Math.max(layers.length - 1, 1);
  layers.slice(1).forEach((layer, i) => {
    const radius = step * (i + 1);
    // Offset each ring so spokes of different rings do not line up.
    const offset = (i % 2) * (Math.PI / layer.length);
    layer.forEach((id, k) => {
      const angle = -Math.PI / 2 + offset + (2 * Math.PI * k) / layer.length;
      positions.set(id, {
        x: cx + radius * Math.cos(angle),
        y: cy + radius * Math.sin(angle),
      });
    });
  });
  return positions;
}
