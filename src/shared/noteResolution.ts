/**
 * Note resolution — the one rule every consumer uses to turn a wikilink
 * target (or an AI tool's `doc` argument) into a note: the host index, the
 * editor webview, Link Guardian and the MCP/LM tools (ADR 0003).
 *
 * Order (the first level with any match decides):
 *   1. exact vault path, or a path suffix when the target names folders
 *      (`docs/readme`, `deep/setup`) — `.md` optional; a bare name with an
 *      extension (`readme.md`) is an exact root path
 *   2. filename (basename without extension)
 *   3. frontmatter alias (`aliases` / `alias`)
 *   4. title
 * Matching is case-insensitive. When a level matches more than one note the
 * result is `ambiguous` with every candidate; given the linking file, `path`
 * is still set to the nearest one (same folder, then fewest path segments,
 * then alphabetical) so the editor can navigate while flagging the link.
 *
 * Pure: no imports, safe in the webview, host and MCP server.
 */

export interface NoteCandidate {
  /** Vault-relative path, e.g. "docs/readme.md". */
  path: string;
  title: string;
  /** Frontmatter aliases; a wikilink may name any of them. */
  aliases?: string[];
}

export type NoteResolution =
  | { status: "found"; path: string; candidates: string[] }
  | { status: "ambiguous"; path?: string; candidates: string[] }
  | { status: "not_found"; path?: undefined; candidates: [] };

export interface NoteIndex {
  byPath: Map<string, string>;
  byStem: Map<string, string[]>;
  byAlias: Map<string, string[]>;
  byTitle: Map<string, string[]>;
  paths: Array<{ key: string; path: string }>;
}

const NOTE_EXTENSION = /\.(md|markdown)$/i;

function pathKey(p: string): string {
  return p.replace(/\\/g, "/").replace(NOTE_EXTENSION, "").toLowerCase();
}

function stemOf(p: string): string {
  const key = pathKey(p);
  return key.slice(key.lastIndexOf("/") + 1);
}

function push(map: Map<string, string[]>, key: string, value: string): void {
  if (!key) return;
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

export function buildNoteIndex(notes: Iterable<NoteCandidate>): NoteIndex {
  const index: NoteIndex = {
    byPath: new Map(),
    byStem: new Map(),
    byAlias: new Map(),
    byTitle: new Map(),
    paths: [],
  };
  for (const note of notes) {
    const key = pathKey(note.path);
    index.byPath.set(key, note.path);
    index.paths.push({ key, path: note.path });
    push(index.byStem, stemOf(note.path), note.path);
    for (const alias of note.aliases ?? []) {
      push(index.byAlias, alias.trim().toLowerCase(), note.path);
    }
    push(index.byTitle, (note.title ?? "").trim().toLowerCase(), note.path);
  }
  return index;
}

/** The target as written, minus `|alias`, `#heading`, escapes and `./`. */
export function cleanNoteTarget(target: string): string {
  let t = target.trim().replace(/\\([\\|#[\]])/g, "$1");
  const alias = t.indexOf("|");
  if (alias !== -1) t = t.slice(0, alias);
  const hash = t.indexOf("#");
  if (hash !== -1) t = t.slice(0, hash);
  return t.trim().replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
}

function dirOf(p: string): string {
  const slash = p.lastIndexOf("/");
  return slash === -1 ? "" : p.slice(0, slash).toLowerCase();
}

/** Nearest to `fromPath`: same folder, then fewest segments, then alphabetical. */
function nearest(candidates: string[], fromPath: string): string {
  const fromDir = dirOf(fromPath.replace(/\\/g, "/"));
  return [...candidates].sort((a, b) => {
    const sameA = dirOf(a) === fromDir ? 0 : 1;
    const sameB = dirOf(b) === fromDir ? 0 : 1;
    if (sameA !== sameB) return sameA - sameB;
    const depth = a.split("/").length - b.split("/").length;
    if (depth !== 0) return depth;
    return a.localeCompare(b);
  })[0];
}

function decide(matches: string[], fromPath?: string): NoteResolution {
  const candidates = [...new Set(matches)].sort((a, b) => a.localeCompare(b));
  if (candidates.length === 1) {
    return { status: "found", path: candidates[0], candidates };
  }
  return {
    status: "ambiguous",
    path: fromPath ? nearest(candidates, fromPath) : undefined,
    candidates,
  };
}

export function resolveNote(
  index: NoteIndex,
  target: string,
  fromPath?: string,
): NoteResolution {
  const clean = cleanNoteTarget(target);
  if (!clean) return { status: "not_found", candidates: [] };
  const key = pathKey(clean);

  // 1. Exact path, or a folder-qualified suffix. A bare name is a filename,
  //    not a path — `readme` must not mean the root readme.md when other
  //    readme.md files exist — so this level needs a folder or an extension.
  const namesPath = key.includes("/") || NOTE_EXTENSION.test(clean);
  const exact = namesPath ? index.byPath.get(key) : undefined;
  if (exact) return { status: "found", path: exact, candidates: [exact] };
  if (key.includes("/")) {
    const suffix = index.paths
      .filter((p) => p.key.endsWith("/" + key))
      .map((p) => p.path);
    if (suffix.length > 0) return decide(suffix, fromPath);
  }

  // 2. Filename.
  const byStem = index.byStem.get(key.slice(key.lastIndexOf("/") + 1));
  if (!key.includes("/") && byStem?.length) return decide(byStem, fromPath);

  // 3. Frontmatter alias (case-insensitive, as written).
  const byAlias = index.byAlias.get(clean.toLowerCase());
  if (byAlias?.length) return decide(byAlias, fromPath);

  // 4. Title (as written, not path-normalised: titles may contain "/" or ".").
  const byTitle = index.byTitle.get(clean.toLowerCase());
  if (byTitle?.length) return decide(byTitle, fromPath);

  return { status: "not_found", candidates: [] };
}
