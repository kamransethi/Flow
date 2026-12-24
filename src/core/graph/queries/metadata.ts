import type { GraphSnapshot, SearchBodies } from "../types";
import { getDocLinks } from "./links";
import {
  AMBIGUOUS_DOC_MESSAGE,
  resolveDoc,
  normalizeDocParam,
} from "../resolveDoc";

function getDocMetadata(graph: GraphSnapshot, input: unknown): unknown {
  const body = (input ?? {}) as Record<string, unknown>;
  const docParam = normalizeDocParam(
    String(body.doc ?? "").trim(),
    String(body.workspace ?? ""),
  );
  const resolved = resolveDoc(graph, docParam);
  if (resolved.status === "not_found")
    return {
      doc: docParam,
      found: false,
      ...(resolved.message ? { message: resolved.message } : {}),
    };
  if (resolved.status === "ambiguous")
    return {
      doc: docParam,
      found: false,
      ambiguous: true,
      matches: resolved.matches,
      message: AMBIGUOUS_DOC_MESSAGE,
    };
  const d = resolved.data;
  return {
    found: true,
    document: { path: resolved.path, title: resolved.title },
    // null = unknown (a graph written before tag sources were recorded).
    tags: d.tags.map((t) => ({ tag: t, source: d.tagSources?.[t] ?? null })),
    properties: Object.entries(d.properties).map(([key, value]) => ({
      key,
      value,
    })),
    counts: { outgoingLinks: d.outgoing.length, backlinks: d.incoming.length },
  };
}

/**
 * flow_get_doc: the doc's metadata (tags, properties, counts) plus its
 * outgoing links and backlinks, as `getDocLinks` reports them.
 */
export function getDoc(
  graph: GraphSnapshot,
  input: unknown,
  bodies?: SearchBodies,
): unknown {
  const meta = getDocMetadata(graph, input) as { found: boolean };
  if (!meta.found) return meta;
  const { outgoing, backlinks } = getDocLinks(graph, input, bodies) as {
    outgoing: unknown[];
    backlinks: unknown[];
  };
  return { ...meta, outgoing, backlinks };
}
