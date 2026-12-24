import type { GraphSnapshot } from "../types";

export interface UnlinkedDoc {
  path: string;
  title: string;
  tags: string[];
}

/**
 * Docs with no links in or out, regardless of tags. Flow's `orphans` excludes
 * tagged notes; this Obsidian-style view is what linking workflows use.
 */
export function findUnlinkedDocs(
  graph: GraphSnapshot,
  input?: unknown,
): { total: number; limit: number; offset: number; results: UnlinkedDoc[] } {
  const body = (input ?? {}) as Record<string, unknown>;
  const limit = Math.max(1, Math.floor(Number(body.limit) || 200));
  const offset = Math.max(0, Math.floor(Number(body.offset) || 0));
  const results = Object.entries(graph.documents)
    .filter(([, d]) => d.outgoing.length === 0 && d.incoming.length === 0)
    .map(([path, d]) => ({ path, title: d.title, tags: d.tags }))
    .sort((a, b) => a.path.localeCompare(b.path));
  return {
    total: results.length,
    limit,
    offset,
    results: results.slice(offset, offset + limit),
  };
}

export function findOrphanedDocs(
  graph: GraphSnapshot,
  input: unknown,
): unknown {
  const body = (input ?? {}) as Record<string, unknown>;
  const includeHints = body.include_similarity_hints === true;
  const limit = Math.max(1, Math.floor(Number(body.limit) || 200));
  const offset = Math.max(0, Math.floor(Number(body.offset) || 0));
  const total = graph.orphans.length;

  const orphans = graph.orphans.slice(offset, offset + limit).map((p) => ({
    path: p,
    title: graph.documents[p]?.title ?? "",
  }));

  if (!includeHints) return { total, results: orphans };

  const results = orphans.map((o) => {
    const stem = o.path.replace(/\.md$/i, "").split("/").pop() ?? "";
    const titleTerm = (o.title.trim() || stem).toLowerCase();
    const hints = Object.entries(graph.documents)
      .filter(
        ([p, d]) =>
          p !== o.path &&
          ((d.title || "").toLowerCase().includes(titleTerm) ||
            p.toLowerCase().includes(titleTerm)),
      )
      .slice(0, 5)
      .map(([p, d]) => ({ path: p, title: d.title }));
    return { ...o, similarityHints: hints };
  });

  return { total, results };
}
