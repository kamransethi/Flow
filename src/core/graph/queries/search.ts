import type { GraphSnapshot } from "../types";
import { GraphSearchIndex } from "../searchIndex";
import {
  FULL_TEXT_SEARCH_OFF_MESSAGE,
  isFullTextOff,
} from "../../../shared/fullTextSearch";

// One index per bodies object: the snapshot caches (LM tools, MCP server)
// hand out the same object until the files change, so it is built once per
// graph version, not per call.
const indexes = new WeakMap<Record<string, string>, GraphSearchIndex>();

function searchIndexFor(
  graph: GraphSnapshot,
  bodies: Record<string, string>,
): GraphSearchIndex {
  let index = indexes.get(bodies);
  if (!index) {
    index = new GraphSearchIndex();
    for (const [docPath, body] of Object.entries(bodies)) {
      index.load(docPath, graph.documents[docPath]?.title ?? "", body);
    }
    index.rebuild();
    indexes.set(bodies, index);
  }
  return index;
}

/**
 * flow_search_docs — the same ranked search (with substring fallback) as the
 * editor's Knowledge Graph search (core/graph/searchIndex.ts).
 */
export function findDocs(
  graph: GraphSnapshot,
  bodies: Record<string, string>,
  input: unknown,
): unknown {
  const body = (input ?? {}) as Record<string, unknown>;
  const query = String(body.query ?? "").trim();
  const limit = Math.max(1, Math.floor(Number(body.limit) || 20));
  const offset = Math.max(0, Math.floor(Number(body.offset) || 0));
  if (!query) return { query, total: 0, results: [] };
  if (
    isFullTextOff(
      Object.keys(graph.documents).length,
      Object.keys(bodies).length,
    )
  ) {
    return { query, total: 0, results: [], note: FULL_TEXT_SEARCH_OFF_MESSAGE };
  }
  const page = searchIndexFor(graph, bodies).searchPage(query, limit, offset);
  const results = page.results.map((hit) => ({
    ...hit,
    title: graph.documents[hit.path]?.title ?? hit.title,
  }));
  return { query, total: page.total, results };
}
