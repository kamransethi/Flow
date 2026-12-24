/**
 * "Find node" matching and the header count text (spec 125, P-04/P-07). Pure.
 */
import { nodeFolder, nodeRelativePath } from "./graphWebviewHelpers";

export interface FindCandidate {
  id: string;
  title: string;
  displayLabel?: string;
  relativePath?: string;
  tags?: ReadonlyArray<{ label: string }>;
}

export interface FindLink {
  source: string;
  target: string;
  context?: string;
}

export type FindReason = "title" | "tag" | "folder" | "link";

export interface FindResult {
  id: string;
  title: string;
  label: string;
  folder: string;
  reason: FindReason;
  snippet?: string;
  rank: number;
}

const MAX_SNIPPET = 120;

function rankOf(title: string, q: string): number {
  if (title === q) return 0;
  if (title.startsWith(q)) return 1;
  if (title.split(/[\s\-_/.]+/).some((word) => word.startsWith(q))) return 2;
  return title.includes(q) ? 3 : -1;
}

function snippetAround(text: string, q: string): string {
  const trimmed = text.trim();
  const at = trimmed.toLowerCase().indexOf(q);
  if (trimmed.length <= MAX_SNIPPET) return trimmed;
  const start = Math.max(0, Math.min(at - 40, trimmed.length - MAX_SNIPPET));
  const cut = trimmed.slice(start, start + MAX_SNIPPET).trim();
  return `${start > 0 ? "\u2026" : ""}${cut}${start + MAX_SNIPPET < trimmed.length ? "\u2026" : ""}`;
}

function linkContexts(links: readonly FindLink[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const add = (id: string, context: string | undefined): void => {
    if (!context?.trim()) return;
    const list = out.get(id);
    if (list) list.push(context);
    else out.set(id, [context]);
  };
  for (const link of links) {
    add(link.source, link.context);
  }
  return out;
}

/**
 * Node search over titles, tags, folders and incident link text. Every
 * whitespace-separated term must match one field; results are ranked by the
 * strongest match (title, then tag, folder, link text) and then by title.
 */
export function searchGraphNodes(
  nodes: readonly FindCandidate[],
  links: readonly FindLink[],
  query: string,
): FindResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const terms = q.split(/\s+/).filter(Boolean);
  const contexts = linkContexts(links);
  const results: FindResult[] = [];

  for (const node of nodes) {
    const title = node.title.toLowerCase();
    const tags = (node.tags ?? []).map((t) => t.label.toLowerCase());
    const folder =
      node.relativePath !== undefined
        ? nodeFolder({ nodeId: node.id, relativePath: node.relativePath })
        : "";
    const path = (
      node.relativePath ?? nodeRelativePath({ nodeId: node.id })
    ).toLowerCase();
    const linkText = (contexts.get(node.id) ?? []).join(" \n ");
    const folderText = folder.toLowerCase() || path;

    let matchedAll = true;
    let bestReason: FindReason = "title";
    let bestRank = Number.POSITIVE_INFINITY;
    let total = 0;
    for (const term of terms) {
      let termRank: number;
      let termReason: FindReason;
      const titleRank = rankOf(title, term);
      if (titleRank >= 0) {
        termRank = titleRank;
        termReason = "title";
      } else if (tags.some((tag) => tag === term || tag.includes(term))) {
        termRank = tags.some((tag) => tag === term) ? 4 : 5;
        termReason = "tag";
      } else if (folderText.includes(term)) {
        termRank = 6;
        termReason = "folder";
      } else if (linkText.includes(term)) {
        termRank = 7;
        termReason = "link";
      } else {
        matchedAll = false;
        break;
      }
      total += termRank;
      if (termRank < bestRank) {
        bestRank = termRank;
        bestReason = termReason;
      }
    }
    if (!matchedAll) continue;

    let snippet: string | undefined;
    if (bestReason === "link") {
      const match = (contexts.get(node.id) ?? []).find((c) =>
        c.toLowerCase().includes(terms[0]),
      );
      if (match) snippet = snippetAround(match, terms[0]);
    }
    results.push({
      id: node.id,
      title: node.title,
      label: node.displayLabel ?? node.title,
      folder,
      reason: bestReason,
      ...(snippet ? { snippet } : {}),
      rank: total,
    });
  }

  return results.sort(
    (a, b) =>
      a.rank - b.rank ||
      a.title.localeCompare(b.title) ||
      a.id.localeCompare(b.id),
  );
}

/** Enter moves to the next match, Shift+Enter to the previous; wraps. -1 when none. */
export function nextMatchIndex(
  current: number,
  count: number,
  backwards = false,
): number {
  if (count <= 0) return -1;
  if (current < 0 || current >= count) return backwards ? count - 1 : 0;
  return (current + (backwards ? -1 : 1) + count) % count;
}

/** Readout next to the find field: "", "No matches" or "2 of 5". */
export function formatFindStatus(
  query: string,
  index: number,
  count: number,
): string {
  if (!query.trim()) return "";
  if (count === 0) return "No matches";
  return `${Math.max(index, 0) + 1} of ${count}`;
}

const plural = (n: number, one: string, many: string): string =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** Header counts, e.g. "412 nodes · 1,038 links". */
export function formatGraphCounts(nodes: number, links: number): string {
  return `${plural(nodes, "node", "nodes")} · ${plural(links, "link", "links")}`;
}
