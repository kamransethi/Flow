import type { GraphSnapshot } from "../types";
import {
  AMBIGUOUS_DOC_MESSAGE,
  resolveDoc,
  normalizeDocParam,
} from "../resolveDoc";

function bfsNeighbours(graph: GraphSnapshot, startPath: string, depth: number) {
  const scores = new Map<
    string,
    { depth: number; inRank?: number; outRank?: number; tagRank?: number }
  >();
  const queue: Array<{ p: string; d: number }> = [{ p: startPath, d: 0 }];
  const seen = new Set<string>([startPath]);
  let nextInRank = 0,
    nextOutRank = 0,
    nextTagRank = 0;

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.d >= depth) continue;
    const doc = graph.documents[cur.p];
    if (!doc) continue;

    for (const link of doc.outgoing) {
      if (!link.to || link.to === startPath) continue;
      if (!scores.has(link.to)) scores.set(link.to, { depth: cur.d + 1 });
      const b = scores.get(link.to)!;
      if (b.outRank === undefined) b.outRank = nextOutRank++;
      b.depth = Math.min(b.depth, cur.d + 1);
      if (!seen.has(link.to)) {
        seen.add(link.to);
        queue.push({ p: link.to, d: cur.d + 1 });
      }
    }
    for (const link of doc.incoming) {
      if (!link.from || link.from === startPath) continue;
      if (!scores.has(link.from)) scores.set(link.from, { depth: cur.d + 1 });
      const b = scores.get(link.from)!;
      if (b.inRank === undefined) b.inRank = nextInRank++;
      b.depth = Math.min(b.depth, cur.d + 1);
      if (!seen.has(link.from)) {
        seen.add(link.from);
        queue.push({ p: link.from, d: cur.d + 1 });
      }
    }
  }

  // Tag-based neighbours
  const startDoc = graph.documents[startPath];
  if (startDoc) {
    const tagSet = new Set(startDoc.tags);
    for (const [p, d] of Object.entries(graph.documents)) {
      if (p === startPath) continue;
      if (d.tags.some((t) => tagSet.has(t))) {
        if (!scores.has(p)) scores.set(p, { depth: 1 });
        const b = scores.get(p)!;
        if (b.tagRank === undefined) b.tagRank = nextTagRank++;
      }
    }
  }

  return [...scores.entries()]
    .map(([p, s]) => ({
      path: p,
      title: graph.documents[p]?.title ?? "",
      depth: s.depth,
      score:
        (s.inRank !== undefined ? 10 : 0) +
        (s.outRank !== undefined ? 10 : 0) +
        (s.tagRank !== undefined ? 5 : 0),
      linkType: [
        s.inRank !== undefined ? "backlink" : null,
        s.outRank !== undefined ? "outgoing" : null,
        s.tagRank !== undefined ? "tag" : null,
      ].filter(Boolean),
    }))
    .sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
}

export function getNeighbourhood(
  graph: GraphSnapshot,
  input: unknown,
): unknown {
  const body = (input ?? {}) as Record<string, unknown>;
  const docParam = normalizeDocParam(
    String(body.doc ?? "").trim(),
    String(body.workspace ?? ""),
  );
  const depth = Math.min(3, Math.max(1, Math.floor(Number(body.depth) || 1)));
  const limit = Math.max(1, Math.floor(Number(body.limit) || 50));
  const offset = Math.max(0, Math.floor(Number(body.offset) || 0));
  const resolved = resolveDoc(graph, docParam);
  if (resolved.status === "not_found")
    return {
      doc: docParam,
      found: false,
      ...(resolved.message ? { message: resolved.message } : {}),
      results: [],
    };
  if (resolved.status === "ambiguous")
    return {
      doc: docParam,
      found: false,
      ambiguous: true,
      matches: resolved.matches,
      message: AMBIGUOUS_DOC_MESSAGE,
    };
  const all = bfsNeighbours(graph, resolved.path, depth);
  return {
    doc: docParam,
    found: true,
    path: resolved.path,
    total: all.length,
    results: all.slice(offset, offset + limit),
  };
}

export function getBlastRadius(graph: GraphSnapshot, input: unknown): unknown {
  const body = (input ?? {}) as Record<string, unknown>;
  const docParam = normalizeDocParam(
    String(body.doc ?? "").trim(),
    String(body.workspace ?? ""),
  );
  const depth = Math.min(3, Math.max(1, Math.floor(Number(body.depth) || 2)));
  const limit = Math.max(1, Math.floor(Number(body.limit) || 50));
  const offset = Math.max(0, Math.floor(Number(body.offset) || 0));
  const resolved = resolveDoc(graph, docParam);
  if (resolved.status === "not_found")
    return {
      doc: docParam,
      found: false,
      ...(resolved.message ? { message: resolved.message } : {}),
      results: [],
    };
  if (resolved.status === "ambiguous")
    return {
      doc: docParam,
      found: false,
      ambiguous: true,
      matches: resolved.matches,
      message: AMBIGUOUS_DOC_MESSAGE,
    };

  // Blast radius = who would be affected if this doc changed (inbound links, BFS)
  const affected = new Map<string, { depth: number }>();
  const queue: Array<{ p: string; d: number }> = [{ p: resolved.path, d: 0 }];
  const seen = new Set<string>([resolved.path]);

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.d >= depth) continue;
    const doc = graph.documents[cur.p];
    if (!doc) continue;
    for (const link of doc.incoming) {
      if (!affected.has(link.from))
        affected.set(link.from, { depth: cur.d + 1 });
      if (!seen.has(link.from)) {
        seen.add(link.from);
        queue.push({ p: link.from, d: cur.d + 1 });
      }
    }
  }

  const all = [...affected.entries()]
    .map(([p, s]) => ({
      path: p,
      title: graph.documents[p]?.title ?? "",
      depth: s.depth,
    }))
    .sort((a, b) => a.depth - b.depth || a.path.localeCompare(b.path));

  return {
    doc: docParam,
    found: true,
    total: all.length,
    results: all.slice(offset, offset + limit),
  };
}
