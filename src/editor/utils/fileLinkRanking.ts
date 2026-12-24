/**
 * Proximity ranking for the file link pickers (spec 173).
 *
 * Pure: no `vscode`, no I/O. Paths are workspace-relative with `/`
 * separators; a file in a second workspace root is `//<rootName>/<rel>`. The
 * caller supplies the file list, graph context, recents and modification
 * times; this module orders them. Output paths are still workspace-relative
 * (the handler makes them document-relative).
 */

import path from "path";
import {
  FILE_LINK_GROUPS,
  type FileLinkCandidate,
  type FileLinkGroup,
  type FileLinkSearchMode,
} from "../../shared/payloads/fileLinkPayloads";

/** Rows returned per query. */
export const FILE_LINK_RESULT_LIMIT = 20;
const RECENT_CAP = 5;
const ATTACHMENTS_CAP = 8;
const LINKED_CAP = 8;
/** Distance for files in another workspace root. */
const FAR = 10_000;

export interface Hop1Entry {
  /** Number of links connecting the document and this file. */
  count: number;
  /** "outgoing" and "backlink" are notes; "file" is a non-note file. */
  kind: "outgoing" | "backlink" | "file";
}

export interface FileLinkGraphContext {
  hop1: Map<string, Hop1Entry>;
  hop2: Set<string>;
  linkedByDoc: Set<string>;
}

export interface FileLinkRankInput extends FileLinkGraphContext {
  files: readonly string[];
  docPath: string;
  /** Workspace-relative media folder of the document, or null. */
  mediaFolder: string | null;
  /** The media folder is shared by many notes (`workspaceFolder` base). */
  mediaShared: boolean;
  /** Newest first, workspace-relative. */
  recents: readonly string[];
  /** Modification time (ms) for the files that were statted. */
  mtimes: ReadonlyMap<string, number>;
  query: string;
  mode: FileLinkSearchMode;
  limit?: number;
}

const IMAGE_RE = /\.(png|jpe?g|gif|svg|webp|bmp|ico|tiff?)$/i;

function dirOf(p: string): string {
  const i = p.lastIndexOf("/");
  return i < 0 ? "" : p.slice(0, i);
}

function nameOf(p: string): string {
  return p.slice(p.lastIndexOf("/") + 1);
}

/** Split `//root/rest` into its root token and the rest. */
function splitRoot(p: string): { root: string; rest: string } {
  if (!p.startsWith("//")) return { root: "", rest: p };
  const i = p.indexOf("/", 2);
  return i < 0
    ? { root: p.slice(2), rest: "" }
    : { root: p.slice(2, i), rest: p.slice(i + 1) };
}

function dirDistance(a: string, b: string): number {
  if (a === b) return 0;
  const pa = a ? a.split("/") : [];
  const pb = b ? b.split("/") : [];
  let common = 0;
  while (
    common < pa.length &&
    common < pb.length &&
    pa[common] === pb[common]
  ) {
    common++;
  }
  return pa.length - common + (pb.length - common);
}

/** Steps between the folders of two files via their common ancestor. */
export function folderDistance(a: string, b: string): number {
  const ra = splitRoot(a);
  const rb = splitRoot(b);
  if (ra.root !== rb.root) return FAR;
  return dirDistance(dirOf(ra.rest), dirOf(rb.rest));
}

/**
 * Resolve a link href found in a note to a workspace-relative path. Null for
 * URLs, pure anchors and paths that leave the workspace.
 */
export function resolveLinkTarget(
  href: string,
  fromPath: string,
): string | null {
  let target = href.trim();
  if (target.startsWith("<") && target.endsWith(">")) {
    target = target.slice(1, -1);
  }
  target = target.split("#")[0].split("?")[0];
  if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target)) return null;
  try {
    target = decodeURIComponent(target);
  } catch {
    // keep the raw text
  }
  const joined = target.startsWith("/")
    ? target.replace(/^\/+/, "")
    : path.posix.join(dirOf(fromPath), target);
  const normalized = path.posix.normalize(joined);
  if (
    !normalized ||
    normalized === "." ||
    normalized.startsWith("../") ||
    normalized === ".."
  ) {
    return null;
  }
  return normalized;
}

export interface FileLinkGraphSource {
  getOutgoingLinks(docPath: string): Array<{
    rawTarget: string;
    targetPath: string | null;
    linkType: "wikilink" | "markdown";
  }>;
  getBacklinks(docPath: string): Array<{ sourcePath: string }>;
}

function bump(
  map: Map<string, Hop1Entry>,
  key: string,
  kind: Hop1Entry["kind"],
): void {
  const entry = map.get(key);
  if (entry) entry.count++;
  else map.set(key, { count: 1, kind });
}

/**
 * Hop-1, hop-2 and linked-by-document sets from the knowledge graph (R5, R6,
 * R11). Empty when the graph is not loaded.
 */
export function buildFileLinkGraphContext(
  db: FileLinkGraphSource | null | undefined,
  docPath: string,
): FileLinkGraphContext {
  const hop1 = new Map<string, Hop1Entry>();
  const hop2 = new Set<string>();
  const linkedByDoc = new Set<string>();
  if (!db) return { hop1, hop2, linkedByDoc };

  const notes: string[] = [];
  for (const link of db.getOutgoingLinks(docPath)) {
    if (link.targetPath) {
      if (link.targetPath === docPath) continue;
      if (!hop1.has(link.targetPath)) notes.push(link.targetPath);
      bump(hop1, link.targetPath, "outgoing");
      linkedByDoc.add(link.targetPath);
    } else if (link.linkType === "markdown") {
      const file = resolveLinkTarget(link.rawTarget, docPath);
      if (file && file !== docPath) {
        bump(hop1, file, "file");
        linkedByDoc.add(file);
      }
    }
  }
  for (const { sourcePath } of db.getBacklinks(docPath)) {
    if (sourcePath === docPath) continue;
    if (!hop1.has(sourcePath)) notes.push(sourcePath);
    bump(hop1, sourcePath, "backlink");
  }
  const hopNotes = new Set(notes);
  for (const note of hopNotes) {
    for (const link of db.getOutgoingLinks(note)) {
      if (link.targetPath) {
        if (link.targetPath !== docPath && !hop1.has(link.targetPath)) {
          hop2.add(link.targetPath);
        }
      } else if (link.linkType === "markdown") {
        const file = resolveLinkTarget(link.rawTarget, note);
        if (file && file !== docPath) bump(hop1, file, "file");
      }
    }
  }
  return { hop1, hop2, linkedByDoc };
}

/**
 * Files worth a `stat` for modification-time ordering: media folder first,
 * then nearby folders, then hop-2 notes, bounded by `limit`.
 */
export function listMtimeCandidates(o: {
  files: readonly string[];
  docPath: string;
  mediaFolder: string | null;
  hop2: ReadonlySet<string>;
  limit: number;
}): string[] {
  const prefix = o.mediaFolder ? `${o.mediaFolder}/` : null;
  const media: string[] = [];
  const near: string[] = [];
  const hop: string[] = [];
  for (const f of o.files) {
    if (f === o.docPath) continue;
    if (prefix !== null && f.startsWith(prefix)) {
      if (media.length < o.limit) media.push(f);
    } else if (near.length < o.limit && folderDistance(o.docPath, f) <= 1) {
      near.push(f);
    } else if (hop.length < o.limit && o.hop2.has(f)) {
      hop.push(f);
    }
    if (media.length >= o.limit) break;
  }
  return [...media, ...near, ...hop].slice(0, o.limit);
}

/** Keep the `k` smallest items under `cmp`, sorted. O(n) for small k. */
function topK<T>(items: Iterable<T>, k: number, cmp: (a: T, b: T) => number) {
  const out: T[] = [];
  if (k <= 0) return out;
  for (const item of items) {
    if (out.length === k && cmp(item, out[k - 1]) >= 0) continue;
    let i = out.length < k ? out.length : k - 1;
    if (out.length < k) out.push(item);
    while (i > 0 && cmp(item, out[i - 1]) < 0) {
      out[i] = out[i - 1];
      i--;
    }
    out[i] = item;
  }
  return out;
}

const byName = (a: string, b: string) => nameOf(a).localeCompare(nameOf(b));

function toCandidate(
  p: string,
  linkedByDoc: ReadonlySet<string>,
  group?: FileLinkGroup,
): FileLinkCandidate {
  const c: FileLinkCandidate = { filename: nameOf(p), path: p };
  if (group) c.group = group;
  if (linkedByDoc.has(p)) c.linked = true;
  return c;
}

/** Distance lookups cached per folder: many files share a folder. */
function makeDistance(docPath: string) {
  const cache = new Map<string, number>();
  return (file: string): number => {
    const dir = dirOf(file);
    let d = cache.get(dir);
    if (d === undefined) {
      d = folderDistance(docPath, `${dir}/x`);
      cache.set(dir, d);
    }
    return d;
  };
}

const KIND_RANK = { outgoing: 0, backlink: 1, file: 2 } as const;

export function rankFileLinkCandidates(
  input: FileLinkRankInput,
): FileLinkCandidate[] {
  const limit = input.limit ?? FILE_LINK_RESULT_LIMIT;
  const query = input.query.trim();
  return query ? rankTyped(input, query, limit) : rankGrouped(input, limit);
}

function isInMedia(prefix: string | null, f: string): boolean {
  return prefix !== null && f.startsWith(prefix);
}

function rankGrouped(
  input: FileLinkRankInput,
  limit: number,
): FileLinkCandidate[] {
  const { docPath, hop1, hop2, linkedByDoc, mtimes } = input;
  const imageOnly = input.mode === "image";
  const prefix = input.mediaFolder ? `${input.mediaFolder}/` : null;
  const distance = makeDistance(docPath);
  const mtime = (p: string) => mtimes.get(p) ?? 0;
  const used = new Set<string>([docPath]);
  const out: FileLinkCandidate[] = [];
  const room = () => limit - out.length;
  const push = (paths: string[], group: FileLinkGroup) => {
    for (const p of paths) {
      used.add(p);
      out.push(toCandidate(p, linkedByDoc, group));
    }
  };
  const eligible = (p: string) =>
    !used.has(p) && (!imageOnly || IMAGE_RE.test(p));

  // One pass over the file list: split into media, nearby and the rest.
  const fileSet = new Set(input.files);
  const media: string[] = [];
  const nearby: string[] = [];
  const rest: string[] = [];
  for (const f of input.files) {
    if (f === docPath || (imageOnly && !IMAGE_RE.test(f))) continue;
    if (isInMedia(prefix, f)) media.push(f);
    if (distance(f) <= 1 || hop2.has(f)) nearby.push(f);
    else rest.push(f);
  }

  // Recent
  const recent: string[] = [];
  for (const p of input.recents) {
    if (recent.length >= Math.min(RECENT_CAP, room())) break;
    if (fileSet.has(p) && eligible(p) && !recent.includes(p)) recent.push(p);
  }
  push(recent, "recent");

  // Attachments
  const preferred = (p: string) =>
    input.mediaShared && (linkedByDoc.has(p) || hop1.has(p)) ? 0 : 1;
  const attachments = topK(
    media.filter(eligible),
    Math.min(ATTACHMENTS_CAP, room()),
    (a, b) =>
      preferred(a) - preferred(b) || mtime(b) - mtime(a) || byName(a, b),
  );
  push(attachments, "attachments");

  // Linked (graph hop 1)
  const linkedPaths = [...hop1.keys()].filter(
    (p) => fileSet.has(p) && eligible(p),
  );
  const linked = topK(linkedPaths, Math.min(LINKED_CAP, room()), (a, b) => {
    const ea = hop1.get(a)!;
    const eb = hop1.get(b)!;
    return (
      eb.count - ea.count ||
      KIND_RANK[ea.kind] - KIND_RANK[eb.kind] ||
      byName(a, b)
    );
  });
  push(linked, "linked");

  // Nearby: distance 0, then 1, then hop-2 notes; newest first.
  const nearKey = (p: string) => {
    const d = distance(p);
    return d <= 1 ? d : 2;
  };
  push(
    topK(
      nearby.filter(eligible),
      room(),
      (a, b) => nearKey(a) - nearKey(b) || mtime(b) - mtime(a) || byName(a, b),
    ),
    "nearby",
  );

  // Workspace: everything else by distance, then name.
  push(
    topK(
      rest.filter(eligible).concat(
        // overflow from earlier capped groups
        media
          .filter(eligible)
          .filter((p) => !nearby.includes(p) && !rest.includes(p)),
      ),
      room(),
      (a, b) => distance(a) - distance(b) || byName(a, b),
    ),
    "workspace",
  );
  return out;
}

function isSubsequence(needle: string, hay: string): boolean {
  let i = 0;
  for (let j = 0; j < hay.length && i < needle.length; j++) {
    if (hay[j] === needle[i]) i++;
  }
  return i === needle.length;
}

interface TypedRow {
  path: string;
  bucket: number;
  group: number;
  inner: number;
  inner2: number;
}

function rankTyped(
  input: FileLinkRankInput,
  query: string,
  limit: number,
): FileLinkCandidate[] {
  const { docPath, hop1, hop2, linkedByDoc, mtimes } = input;
  const imageOnly = input.mode === "image";
  const prefix = input.mediaFolder ? `${input.mediaFolder}/` : null;
  const distance = makeDistance(docPath);
  const q = query.toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  const multi = words.length > 1;
  const recentIdx = new Map<string, number>();
  input.recents.forEach((p, i) => recentIdx.set(p, i));
  const groupIdx = (g: FileLinkGroup) => FILE_LINK_GROUPS.indexOf(g);

  const rows: TypedRow[] = [];
  for (const f of input.files) {
    if (f === docPath || (imageOnly && !IMAGE_RE.test(f))) continue;
    const lower = f.toLowerCase();
    const name = nameOf(lower);
    const stem = name.includes(".")
      ? name.slice(0, name.lastIndexOf("."))
      : name;
    let bucket = -1;
    if (name === q || stem === q) bucket = 0;
    else if (name.startsWith(q)) bucket = 1;
    else if (name.includes(q)) bucket = 2;
    else if (!multi && isSubsequence(q, name)) bucket = 3;
    else if (words.every((w) => lower.includes(w))) bucket = 4;
    if (bucket < 0) continue;

    // Proximity: group order, then the group's own order.
    let group: FileLinkGroup;
    let inner: number;
    let inner2 = 0;
    const r = recentIdx.get(f);
    if (r !== undefined && r < RECENT_CAP) {
      group = "recent";
      inner = r;
    } else if (isInMedia(prefix, f)) {
      group = "attachments";
      inner = -(mtimes.get(f) ?? 0);
    } else if (hop1.has(f)) {
      const e = hop1.get(f)!;
      group = "linked";
      inner = -e.count;
      inner2 = KIND_RANK[e.kind];
    } else {
      const d = distance(f);
      if (d <= 1 || hop2.has(f)) {
        group = "nearby";
        inner = d <= 1 ? d : 2;
        inner2 = -(mtimes.get(f) ?? 0);
      } else {
        group = "workspace";
        inner = d;
      }
    }
    rows.push({ path: f, bucket, group: groupIdx(group), inner, inner2 });
  }
  return topK(
    rows,
    limit,
    (a, b) =>
      a.bucket - b.bucket ||
      a.group - b.group ||
      a.inner - b.inner ||
      a.inner2 - b.inner2 ||
      byName(a.path, b.path),
  ).map((r) => toCandidate(r.path, linkedByDoc));
}
