import type { GraphSnapshot } from "../types";
import {
  AMBIGUOUS_DOC_MESSAGE,
  normalizeDocParam,
  resolveDoc,
} from "../resolveDoc";

export interface LinkSuggestion {
  path: string;
  title: string;
  score: number;
  reasons: string[];
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "into",
  "that",
  "this",
  "note",
  "notes",
  "doc",
  "docs",
  "md",
  "a",
  "an",
  "of",
  "to",
  "in",
  "on",
  "is",
  "my",
  "our",
  "how",
  "what",
]);

function tokensOf(title: string, p: string): string[] {
  const stem =
    p
      .replace(/\.(md|markdown)$/i, "")
      .split("/")
      .pop() ?? "";
  return `${title} ${stem}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2 && !STOP_WORDS.has(t));
}

function commonNeighbours(
  graph: GraphSnapshot,
  aPath: string,
  bPath: string,
): number {
  const a = graph.documents[aPath];
  const b = graph.documents[bPath];
  if (!a || !b) return 0;
  const neighbours = (d: (typeof graph.documents)[string]) => {
    const set = new Set<string>();
    for (const l of d.outgoing) if (l.to) set.add(l.to);
    for (const l of d.incoming) if (l.from) set.add(l.from);
    set.delete(aPath);
    set.delete(bPath);
    return set;
  };
  const aNeighbours = neighbours(a);
  let count = 0;
  for (const n of neighbours(b)) if (aNeighbours.has(n)) count++;
  return count;
}

/**
 * Rank likely link targets for a note by shared tags, title/stem words and
 * common link neighbours. Pure metadata; adapters may combine it with search.
 */
export function getLinkSuggestions(
  graph: GraphSnapshot,
  input: unknown,
): unknown {
  const body = (input ?? {}) as Record<string, unknown>;
  const docParam = normalizeDocParam(
    String(body.doc ?? "").trim(),
    String(body.workspace ?? ""),
  );
  const limit = Math.max(1, Math.floor(Number(body.limit) || 5));
  const offset = Math.max(0, Math.floor(Number(body.offset) || 0));
  const resolved = resolveDoc(graph, docParam);
  if (resolved.status === "not_found") {
    return {
      doc: docParam,
      found: false,
      ...(resolved.message ? { message: resolved.message } : {}),
      candidates: [],
      total: 0,
    };
  }
  if (resolved.status === "ambiguous") {
    return {
      doc: docParam,
      found: false,
      ambiguous: true,
      matches: resolved.matches,
      message: AMBIGUOUS_DOC_MESSAGE,
      candidates: [],
      total: 0,
    };
  }
  const srcPath = resolved.path;
  const src = resolved.data;
  const srcTags = new Set(src.tags.map((t) => t.toLowerCase()));
  const srcTokens = new Set(tokensOf(src.title, srcPath));
  const linked = new Set<string>();
  for (const link of src.outgoing) if (link.to) linked.add(link.to);
  for (const link of src.incoming) linked.add(link.from);
  const candidates: LinkSuggestion[] = [];

  for (const [p, d] of Object.entries(graph.documents)) {
    if (p === srcPath || linked.has(p)) continue;
    const reasons: string[] = [];
    let score = 0;
    const sharedTags = d.tags
      .map((t) => t.toLowerCase())
      .filter((t) => srcTags.has(t));
    if (sharedTags.length > 0) {
      score += sharedTags.length * 3;
      reasons.push(`shared tags: ${sharedTags.map((t) => `#${t}`).join(", ")}`);
    }
    const sharedTokens = [
      ...new Set(tokensOf(d.title, p).filter((t) => srcTokens.has(t))),
    ];
    if (sharedTokens.length > 0) {
      score += sharedTokens.length * 1.5;
      reasons.push(`title words: ${sharedTokens.join(", ")}`);
    }
    const common = commonNeighbours(graph, srcPath, p);
    if (common > 0) {
      score += common * 2;
      reasons.push(`${common} shared link neighbour(s)`);
    }
    if (score > 0) {
      candidates.push({ path: p, title: d.title, score, reasons });
    }
  }
  candidates.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
  return {
    doc: srcPath,
    found: true,
    total: candidates.length,
    candidates: candidates.slice(offset, offset + limit),
  };
}
