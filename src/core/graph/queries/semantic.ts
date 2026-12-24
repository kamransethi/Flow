/**
 * flow_semantic_search core (spec 165): nearest chunks by dot product
 * (vectors are L2-normalised), fused per file with keyword search through
 * reciprocal rank fusion, optionally expanded by 1-hop graph neighbours.
 */

import type { GraphSnapshot } from "../types";
import { extractSnippet, type SearchHit } from "../searchIndex";
import type { SemanticChunkRow, SemanticIndex } from "../semanticStore";
import { findDocs } from "./search";
import {
  FULL_TEXT_SEARCH_OFF_MESSAGE,
  isFullTextOff,
} from "../../../shared/fullTextSearch";

export type SemanticSource = "vector" | "fts" | "graph";

export interface SemanticSearchResult {
  path: string;
  title: string;
  headerPath?: string;
  snippet: string;
  score: number;
  sources: SemanticSource[];
}

export interface SemanticSearchInput {
  graph: GraphSnapshot;
  bodies: Record<string, string>;
  index: SemanticIndex;
  queryVector: Float32Array;
  query: string;
  limit?: number;
  expand?: boolean;
  /**
   * Reads one file's text from disk. Used for snippets when full-text search
   * is off and `bodies` is empty (spec 172 B2.5).
   */
  readBody?: (docPath: string) => string | undefined;
}

const SNIPPET_CHARS = 280;
const EXPAND_TOP = 3;

/** The `k` rows with the highest dot product against `queryVector`. */
export function topK(
  index: SemanticIndex,
  queryVector: Float32Array,
  k: number,
): Array<{ row: SemanticChunkRow; score: number }> {
  const dims = queryVector.length;
  const scored = index.rows.map((row, i) => {
    let dot = 0;
    const base = i * dims;
    for (let d = 0; d < dims; d++)
      dot += index.vectors[base + d] * queryVector[d];
    return { row, score: dot };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, Math.max(0, k));
}

/** Reciprocal rank fusion: score(key) = Σ 1 / (k + rank), rank from 1. */
export function fuseRrf(
  lists: string[][],
  k = 60,
): Array<{ key: string; score: number }> {
  const scores = new Map<string, number>();
  for (const list of lists) {
    list.forEach((key, i) => {
      scores.set(key, (scores.get(key) ?? 0) + 1 / (k + i + 1));
    });
  }
  return [...scores.entries()]
    .map(([key, score]) => ({ key, score }))
    .sort((a, b) => b.score - a.score);
}

function titleOf(graph: GraphSnapshot, docPath: string): string {
  return graph.documents[docPath]?.title ?? docPath.split("/").pop() ?? docPath;
}

function chunkSnippet(
  body: string | undefined,
  row: SemanticChunkRow,
): string | null {
  if (body === undefined || row.end > body.length) return null;
  const text = body.slice(row.start, row.end).trim();
  if (!text) return null;
  return text.length > SNIPPET_CHARS
    ? `${text.slice(0, SNIPPET_CHARS)}...`
    : text;
}

function isMarkdown(docPath: string): boolean {
  return /\.(md|markdown)$/i.test(docPath);
}

/** Markdown docs whose graph hash differs from the index's, or that it lacks. */
function countStale(graph: GraphSnapshot, rows: SemanticChunkRow[]): number {
  const hashes = new Map<string, string>();
  for (const row of rows) hashes.set(row.path, row.hash);
  let stale = 0;
  for (const [docPath, doc] of Object.entries(graph.documents)) {
    if (isMarkdown(docPath) && hashes.get(docPath) !== doc.hash) stale++;
  }
  return stale;
}

function neighbours(graph: GraphSnapshot, docPath: string): string[] {
  const doc = graph.documents[docPath];
  if (!doc) return [];
  const out: string[] = [];
  for (const link of doc.outgoing) if (link.to) out.push(link.to);
  for (const link of doc.incoming) out.push(link.from);
  return out;
}

export function semanticSearch(input: SemanticSearchInput): {
  results: SemanticSearchResult[];
  staleFiles: number;
  note?: string;
} {
  const { graph, bodies, index, queryVector, query } = input;
  const fullTextOff = isFullTextOff(
    Object.keys(graph.documents).length,
    Object.keys(bodies).length,
  );
  const bodyOf = (p: string): string | undefined =>
    bodies[p] ?? (fullTextOff ? input.readBody?.(p) : undefined);
  const limit = Math.max(1, Math.floor(input.limit ?? 10));

  const bestChunk = new Map<string, { row: SemanticChunkRow; score: number }>();
  for (const hit of topK(index, queryVector, Math.max(50, limit * 5))) {
    if (!bestChunk.has(hit.row.path)) bestChunk.set(hit.row.path, hit);
  }
  const vectorPaths = [...bestChunk.keys()];

  // Off: no keyword half; vectors only.
  const fts = (
    fullTextOff
      ? { results: [] }
      : findDocs(graph, bodies, { query, limit: limit * 2 })
  ) as {
    results: SearchHit[];
  };
  const ftsHits = new Map(fts.results.map((h) => [h.path, h]));
  const ftsPaths = [...ftsHits.keys()];

  const results: SemanticSearchResult[] = fuseRrf([vectorPaths, ftsPaths])
    .slice(0, limit)
    .map(({ key, score }) => {
      const chunk = bestChunk.get(key);
      const ftsHit = ftsHits.get(key);
      const sources: SemanticSource[] = [];
      if (chunk) sources.push("vector");
      if (ftsHit) sources.push("fts");
      const snippet =
        (chunk && chunkSnippet(bodyOf(key), chunk.row)) ??
        ftsHit?.snippet ??
        extractSnippet(bodyOf(key) ?? "", query);
      return {
        path: key,
        title: titleOf(graph, key),
        ...(chunk?.row.headerPath ? { headerPath: chunk.row.headerPath } : {}),
        snippet,
        score,
        sources,
      };
    });

  if (input.expand && results.length > 0) {
    const seen = new Set(results.map((r) => r.path));
    const floor = results[results.length - 1].score;
    const extra: SemanticSearchResult[] = [];
    for (const top of results.slice(0, EXPAND_TOP)) {
      for (const n of neighbours(graph, top.path)) {
        if (seen.has(n) || !graph.documents[n]) continue;
        seen.add(n);
        extra.push({
          path: n,
          title: titleOf(graph, n),
          snippet: extractSnippet(bodyOf(n) ?? "", query),
          score: floor / (2 + extra.length),
          sources: ["graph"],
        });
      }
    }
    results.push(...extra);
  }

  return {
    results,
    staleFiles: countStale(graph, index.rows),
    ...(fullTextOff ? { note: FULL_TEXT_SEARCH_OFF_MESSAGE } : {}),
  };
}
