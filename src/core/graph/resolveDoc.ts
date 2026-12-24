/**
 * Doc-identifier resolution shared by every graph query (the Language Model
 * tools, ADR 0003).
 */

import type { GraphDocument, GraphSnapshot } from "./types";
import {
  buildNoteIndex,
  resolveNote,
  type NoteIndex,
} from "../../shared/noteResolution";

/**
 * Returns true when `p` looks like an absolute OS path.
 * Vault-relative paths (e.g. `folder/doc.md`) must be used instead.
 */
export function isAbsoluteOsPath(p: string): boolean {
  return p.startsWith("/") || /^[A-Za-z]:[/\\]/.test(p);
}

/**
 * Strip an absolute OS path down to a vault-relative path by removing the
 * workspace root prefix.  If `doc` is already relative (or `workspace` is
 * empty), it is returned unchanged.
 *
 * NOTE: Absolute paths without a matching `workspace` prefix are returned
 * unchanged and will be rejected by `resolveDoc`.  Always pass a vault-relative
 * path (e.g. `folder/doc.md`) or provide `workspace` so the prefix can be stripped.
 *
 * Examples:
 *   normalizeDocParam('/Users/me/vault/folder/doc.md', '/Users/me/vault')
 *   → 'folder/doc.md'
 *
 *   normalizeDocParam('folder/doc.md', '/Users/me/vault')
 *   → 'folder/doc.md'  (unchanged)
 */
export function normalizeDocParam(doc: string, workspace: string): string {
  if (!doc || !workspace) return doc;
  const d = doc.replace(/\\/g, "/");
  const ws = workspace.replace(/\\/g, "/").replace(/\/$/, "");
  if (d.startsWith(ws + "/")) return d.slice(ws.length + 1);
  return doc;
}

export const AMBIGUOUS_DOC_MESSAGE =
  "Multiple docs match — pass the full vault-relative path (e.g. folder/readme.md) to identify which one.";

export type ResolveDocResult =
  | {
      status: "found";
      path: string;
      title: string;
      data: GraphDocument;
    }
  | { status: "not_found"; message?: string }
  | { status: "ambiguous"; matches: string[] };

/**
 * Resolve a doc identifier to a single graph document.
 *
 * Resolution order (stops at the first level that yields any matches):
 * 1. Exact vault-relative path  — always unambiguous
 * 2. Filename                   — e.g. "README" matches "folder/README.md"
 * 3. Case-insensitive title     — e.g. "My Doc" matches title "my doc"
 * (steps 2-3, and folder-qualified paths, follow src/shared/noteResolution.ts
 * — the same rule the editor and the host index use)
 *
 * If step 2 or 3 yields exactly one match → `found`.
 * If it yields more than one → `ambiguous` with the full list so the
 * caller can surface a useful "please use a full path" message to the AI.
 */
export function resolveDoc(
  graph: GraphSnapshot,
  doc: string,
): ResolveDocResult {
  // 0. Reject absolute OS paths — they were not stripped by normalizeDocParam,
  //    meaning workspace was not provided.  Falling through to stem matching
  //    would return every file with the same basename, which is misleading.
  if (isAbsoluteOsPath(doc)) {
    return {
      status: "not_found",
      message:
        "Pass a vault-relative path (e.g. folder/doc.md). Absolute OS paths are not supported — provide workspace + relative path instead.",
    };
  }

  // 1. The exact key (paths are matched case-sensitively first, as stored).
  if (graph.documents[doc]) {
    return {
      status: "found",
      path: doc,
      title: graph.documents[doc].title,
      data: graph.documents[doc],
    };
  }

  // 2-3. The shared note-resolution rule (path/suffix → filename → title).
  //      No linking file here, so an ambiguous name stays ambiguous: the AI is
  //      asked to retry with a path rather than silently given one.
  const r = resolveNote(noteIndexFor(graph), doc);
  if (r.status === "found") {
    return {
      status: "found",
      path: r.path,
      title: graph.documents[r.path].title,
      data: graph.documents[r.path],
    };
  }
  if (r.status === "ambiguous") {
    return { status: "ambiguous", matches: r.candidates };
  }
  return { status: "not_found" };
}

const noteIndexCache = new WeakMap<GraphSnapshot, NoteIndex>();

function noteIndexFor(graph: GraphSnapshot): NoteIndex {
  let index = noteIndexCache.get(graph);
  if (!index) {
    index = buildNoteIndex(
      Object.entries(graph.documents).map(([path, d]) => ({
        path,
        title: d.title,
      })),
    );
    noteIndexCache.set(graph, index);
  }
  return index;
}
