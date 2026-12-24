/**
 * Tags are case-insensitive everywhere (`#API` and `#api` are one tag) and
 * are counted in documents, never in tag rows. A tag is shown in its most
 * common spelling (ties: alphabetical).
 *
 * foldTagIndex also reads graph.json files written before tags were folded
 * (one tagIndex key per spelling), so the AI tools behave the same on them.
 */

import type { GraphSnapshot } from "./types";

export interface FoldedTag {
  /** Display spelling — the one most documents use. */
  tag: string;
  /** Documents carrying the tag in any spelling, de-duplicated, sorted. */
  paths: string[];
}

/** Fold `spelling → paths` entries into `lower-case tag → FoldedTag`. */
export function foldTags(
  tagIndex: Record<string, string[]>,
): Map<string, FoldedTag> {
  const groups = new Map<string, Map<string, Set<string>>>();
  for (const [spelling, paths] of Object.entries(tagIndex)) {
    const key = spelling.toLowerCase();
    let spellings = groups.get(key);
    if (!spellings) groups.set(key, (spellings = new Map()));
    let docs = spellings.get(spelling);
    if (!docs) spellings.set(spelling, (docs = new Set()));
    for (const p of paths) docs.add(p);
  }
  const folded = new Map<string, FoldedTag>();
  for (const [key, spellings] of groups) {
    const all = new Set<string>();
    let display = "";
    let best = -1;
    for (const [spelling, docs] of spellings) {
      for (const p of docs) all.add(p);
      if (
        docs.size > best ||
        (docs.size === best && spelling.localeCompare(display) < 0)
      ) {
        best = docs.size;
        display = spelling;
      }
    }
    folded.set(key, { tag: display, paths: [...all].sort() });
  }
  return folded;
}

const cache = new WeakMap<GraphSnapshot, Map<string, FoldedTag>>();

export function foldTagIndex(graph: GraphSnapshot): Map<string, FoldedTag> {
  let folded = cache.get(graph);
  if (!folded) {
    folded = foldTags(graph.tagIndex ?? {});
    cache.set(graph, folded);
  }
  return folded;
}

/** Documents carrying `tag` (any case, leading `#` ignored). */
export function docsWithTag(graph: GraphSnapshot, tag: string): FoldedTag {
  const clean = tag.replace(/^#/, "").trim();
  return (
    foldTagIndex(graph).get(clean.toLowerCase()) ?? { tag: clean, paths: [] }
  );
}
