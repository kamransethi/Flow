import type { GraphSnapshot, SearchBodies } from "../types";
import {
  AMBIGUOUS_DOC_MESSAGE,
  resolveDoc,
  normalizeDocParam,
} from "../resolveDoc";
import {
  findSection,
  headingsFromStored,
  matchHeading,
} from "../../../shared/headingUtils";
import { linkFragment } from "../../../shared/linkFragment";
import { findOrphanedDocs, findUnlinkedDocs } from "./orphans";

/** The heading a `#section` link resolves to: the target's headings stored in
 * graph.json (spec 172), else its search.json body; null when neither. */
function sectionHeading(
  graph: GraphSnapshot,
  to: string,
  section: string,
  bodies?: SearchBodies,
): string | null {
  const stored = graph.documents[to]?.headings;
  if (stored)
    return (
      matchHeading(headingsFromStored(stored), section)?.heading.text ?? null
    );
  const body = bodies?.[to];
  if (body === undefined) return null;
  return findSection(body, section)?.heading.text ?? null;
}

/** A doc's outgoing links and backlinks; `#section` links name their heading. */
export function getDocLinks(
  graph: GraphSnapshot,
  input: unknown,
  bodies?: SearchBodies,
): unknown {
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
      outgoing: [],
      backlinks: [],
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
  const outgoing = d.outgoing.map((l) => {
    const section = linkFragment(l);
    return {
      target_title: l.target,
      target_path: l.to,
      target_title_resolved: l.to
        ? (graph.documents[l.to]?.title ?? null)
        : null,
      target_section: section,
      target_heading:
        section && l.to ? sectionHeading(graph, l.to, section, bodies) : null,
      line_number: l.line,
      context: l.text,
      resolved: l.to !== null,
    };
  });
  const backlinks = d.incoming.map((l) => ({
    source_path: l.from,
    source_title: graph.documents[l.from]?.title ?? "",
    line_number: l.line,
    context: l.text,
  }));
  return {
    doc: docParam,
    found: true,
    path: resolved.path,
    outgoing,
    backlinks,
  };
}

function findBrokenLinks(graph: GraphSnapshot, input: unknown): unknown {
  const body = (input ?? {}) as Record<string, unknown>;
  const limit = Math.max(1, Math.floor(Number(body.limit) || 200));
  const offset = Math.max(0, Math.floor(Number(body.offset) || 0));
  const all = graph.brokenLinks.map((l) => ({
    source_path: l.from,
    source_title: graph.documents[l.from]?.title ?? "",
    target_title: l.target,
    line_number: l.line,
    context: l.text,
    // "unresolved-wikilink" | "missing-file" | "missing-heading"; a graph
    // written before v8 has no reason — re-index it in VS Code.
    reason: l.reason ?? null,
    link_type: l.linkType ?? null,
  }));
  const results = all.slice(offset, offset + limit);
  return {
    total: all.length,
    results,
    ...(graph.brokenLinks.some((l) => !l.reason)
      ? {
          note: "This graph predates broken-link reasons and may list existing images/PDFs as broken; open the workspace in VS Code to re-index it.",
        }
      : {}),
  };
}

export const ISSUE_KINDS = [
  "broken_links",
  "isolated_docs",
  "unlinked_docs",
  "diagrams",
] as const;
export type IssueKind = (typeof ISSUE_KINDS)[number];

/**
 * flow_find_issues: `kind` picks the list. `diagrams` needs the workspace
 * files and the Mermaid parser, so the caller passes it in.
 */
export async function findIssues(
  graph: GraphSnapshot,
  input: unknown,
  diagrams?: (limit: number | undefined) => Promise<unknown>,
): Promise<unknown> {
  const body = (input ?? {}) as Record<string, unknown>;
  const kind = String(body.kind ?? "");
  const limit = typeof body.limit === "number" ? body.limit : undefined;
  switch (kind) {
    case "broken_links":
      return { kind, ...(findBrokenLinks(graph, body) as object) };
    case "isolated_docs":
      return { kind, ...(findOrphanedDocs(graph, body) as object) };
    case "unlinked_docs":
      return { kind, ...findUnlinkedDocs(graph, body) };
    case "diagrams":
      if (!diagrams) throw new Error("Diagram checks are not available here.");
      return { kind, ...((await diagrams(limit)) as object) };
    default:
      throw new Error(
        `Unknown kind "${kind}". Use one of: ${ISSUE_KINDS.join(", ")}.`,
      );
  }
}
