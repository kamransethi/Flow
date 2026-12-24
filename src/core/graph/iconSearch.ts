/**
 * flow_search_icons (spec 169): ranked icon lookup for agents, over Flow's
 * Markdown icon index (`dist/icons/index.json`, spec 121) and the OpenFlowKit
 * engine's `icons.json` (`<bundle>/ofk-data`). Pure ranking plus loaders that
 * read each file once per path and cache the result, a failure included.
 * Reads no workspace file and makes no network call. vscode-free.
 */

import * as fs from "fs";
import * as path from "path";
import {
  ICON_ASSET_DIR,
  ICON_INDEX_FILE,
  ICON_SET_IDS,
  PHOSPHOR_WEIGHTS,
  type IconSetId,
} from "../../shared/iconRef";
import { OFK_DATA_DIR } from "./ofkEngine";

export const ICON_CATALOGUE_UNAVAILABLE =
  "icon catalogue not available in this build";
export const ICON_SEARCH_DEFAULT_LIMIT = 20;
export const ICON_SEARCH_MAX_LIMIT = 100;

const INDEX_VERSION = 1;
/** The OFK file name of the engine's icon list. */
const OFK_ICONS_FILE = "icons.json";
/** The grammar's name for the engine's `developer` pack. */
const OFK_DEVELOPER_SET = "tech";
const OFK_SETS = [
  "aws",
  "azure",
  "cncf",
  OFK_DEVELOPER_SET,
  "gcp",
  "tabler",
] as const;

export interface MarkdownIconEntry {
  set: IconSetId;
  name: string;
  keywords: string;
  category: string;
  mask: number;
}

export interface OfkIconEntry {
  /** The grammar's set: `developer` is written `tech`. */
  set: string;
  provider: string;
  slug: string;
  label: string;
  category: string;
}

export interface MarkdownIconResult {
  set: IconSetId;
  name: string;
  category: string;
  panel: string;
  frontmatter: string;
  /** Phosphor only: weights to append to the name as `-bold`, `-fill`, ... */
  weights?: string[];
}

export interface OfkIconResult {
  icon: string;
  label: string;
  category: string;
  provider: string;
}

export interface IconSearchResult {
  target: "markdown" | "ofk";
  query: string;
  set: string | null;
  /** Matches before the limit applied. */
  total: number;
  results: Array<MarkdownIconResult | OfkIconResult>;
  message?: string;
}

// ── Loading ─────────────────────────────────────────────────────────────

export function parseMarkdownIconIndex(
  index: unknown,
): MarkdownIconEntry[] | null {
  if (typeof index !== "object" || index === null) return null;
  const rec = index as Record<string, unknown>;
  if (rec.version !== INDEX_VERSION || !Array.isArray(rec.icons)) return null;
  const out: MarkdownIconEntry[] = [];
  for (const tuple of rec.icons as unknown[]) {
    if (!Array.isArray(tuple)) continue;
    const [set, name, keywords, category, mask] = tuple as unknown[];
    if (typeof set !== "string" || typeof name !== "string") continue;
    if (!(ICON_SET_IDS as readonly string[]).includes(set)) continue;
    out.push({
      set: set as IconSetId,
      name,
      keywords: typeof keywords === "string" ? keywords : "",
      category: typeof category === "string" ? category : "",
      mask: typeof mask === "number" ? mask : 0,
    });
  }
  return out.length > 0 ? out : null;
}

export function parseOfkIcons(list: unknown): OfkIconEntry[] | null {
  if (!Array.isArray(list)) return null;
  const out: OfkIconEntry[] = [];
  for (const item of list as unknown[]) {
    if (typeof item !== "object" || item === null) continue;
    const r = item as Record<string, unknown>;
    if (typeof r.provider !== "string" || typeof r.slug !== "string") continue;
    out.push({
      set: r.provider === "developer" ? OFK_DEVELOPER_SET : r.provider,
      provider: r.provider,
      slug: r.slug,
      label: typeof r.label === "string" ? r.label : "",
      category: typeof r.category === "string" ? r.category : "",
    });
  }
  return out.length > 0 ? out : null;
}

const cache = new Map<string, unknown>();

function loadCached<T>(
  file: string,
  parse: (json: unknown) => T | null,
): T | null {
  if (cache.has(file)) return cache.get(file) as T | null;
  let value: T | null;
  try {
    value = parse(JSON.parse(fs.readFileSync(file, "utf8")));
  } catch {
    value = null;
  }
  cache.set(file, value);
  return value;
}

/** Test hook: forget the cached catalogues. */
export function resetIconSearchCache(): void {
  cache.clear();
}

/** Where the catalogues live: `<distDir>/icons/index.json`, `<bundleDir>/ofk-data/icons.json`. */
export interface IconSearchPaths {
  markdownIndex: string;
  ofkIcons: string;
}

export function iconSearchPaths(
  distDir: string,
  bundleDir: string = path.join(distDir, "side-bundles"),
): IconSearchPaths {
  return {
    markdownIndex: path.join(distDir, ICON_ASSET_DIR, ICON_INDEX_FILE),
    ofkIcons: path.join(bundleDir, OFK_DATA_DIR, OFK_ICONS_FILE),
  };
}

// ── Ranking ─────────────────────────────────────────────────────────────

interface Candidate<T> {
  item: T;
  /** The icon's own names, for exact/prefix/contains tiers. */
  names: string[];
  /** Secondary text: keywords, label, category. */
  text: string;
  /** Alphabetical tie-break key. */
  key: string;
}

/** 0 exact, 1 prefix, 2 contains, 3 text match; null when no match. */
function tier<T>(c: Candidate<T>, q: string, tokens: string[]): number | null {
  if (c.names.some((n) => n === q)) return 0;
  if (c.names.some((n) => n.startsWith(q))) return 1;
  if (c.names.some((n) => n.includes(q))) return 2;
  const hay = `${c.names.join(" ")} ${c.text}`;
  return tokens.every((t) => hay.includes(t)) ? 3 : null;
}

function rank<T>(cands: Array<Candidate<T>>, query: string): T[] {
  const lower = query.trim().toLowerCase();
  const q = lower.replace(/\s+/g, "-");
  const tokens = lower.split(/\s+/);
  const scored: Array<{ c: Candidate<T>; t: number }> = [];
  for (const c of cands) {
    const t = tier(c, q, tokens);
    if (t !== null) scored.push({ c, t });
  }
  scored.sort((a, b) => a.t - b.t || (a.c.key < b.c.key ? -1 : 1));
  return scored.map((s) => s.c.item);
}

function weightsOf(mask: number): string[] {
  return PHOSPHOR_WEIGHTS.filter((_, i) => (mask & (1 << i)) !== 0);
}

function markdownResult(e: MarkdownIconEntry): MarkdownIconResult {
  const codicon = e.set === "codicon";
  const r: MarkdownIconResult = {
    set: e.set,
    name: e.name,
    category: e.category,
    panel: codicon ? `:${e.name}:` : `:icon[${e.set}:${e.name}]:`,
    frontmatter: codicon ? e.name : `${e.set}:${e.name}`,
  };
  if (e.set === "ph") r.weights = weightsOf(e.mask);
  return r;
}

export function rankMarkdownIcons(
  entries: readonly MarkdownIconEntry[],
  query: string,
  set: string | null,
): MarkdownIconResult[] {
  const cands = entries
    .filter((e) => !set || e.set === set)
    .map((e) => ({
      item: e,
      names: [e.name],
      text: `${e.keywords} ${e.category}`.toLowerCase(),
      key: `${e.name}\0${e.set}`,
    }));
  return rank(cands, query).map(markdownResult);
}

export function rankOfkIcons(
  entries: readonly OfkIconEntry[],
  query: string,
  set: string | null,
): OfkIconResult[] {
  const cands = entries
    .filter((e) => !set || e.set === set)
    .map((e) => ({
      item: e,
      names: [e.slug.toLowerCase(), e.label.toLowerCase()],
      text: e.category.toLowerCase(),
      key: `${e.slug}\0${e.set}`,
    }));
  return rank(cands, query).map((e) => ({
    icon: `${e.set}/${e.slug}`,
    label: e.label,
    category: e.category,
    provider: e.provider,
  }));
}

// ── The tool ────────────────────────────────────────────────────────────

/** flow_search_icons. Throws on bad input or a missing catalogue. */
export function searchIcons(
  input: unknown,
  paths: IconSearchPaths,
): IconSearchResult {
  const body = (input ?? {}) as Record<string, unknown>;
  const query = typeof body.query === "string" ? body.query.trim() : "";
  if (!query) throw new Error("query must be a non-blank string.");
  const target = body.target;
  if (target !== "markdown" && target !== "ofk") {
    throw new Error('target must be "markdown" or "ofk".');
  }
  const validSets: readonly string[] =
    target === "markdown" ? ICON_SET_IDS : OFK_SETS;
  let set: string | null = null;
  if (typeof body.set === "string" && body.set.trim()) {
    set = body.set.trim().toLowerCase();
    if (target === "ofk" && set === "developer") set = OFK_DEVELOPER_SET;
    if (!validSets.includes(set)) {
      throw new Error(
        `Unknown set "${body.set}" for target ${target}. Valid sets: ${validSets.join(", ")}.`,
      );
    }
  }
  const rawLimit = typeof body.limit === "number" ? body.limit : NaN;
  const limit = Number.isFinite(rawLimit)
    ? Math.min(ICON_SEARCH_MAX_LIMIT, Math.max(1, Math.floor(rawLimit)))
    : ICON_SEARCH_DEFAULT_LIMIT;

  let all: Array<MarkdownIconResult | OfkIconResult>;
  if (target === "markdown") {
    const entries = loadCached(paths.markdownIndex, parseMarkdownIconIndex);
    if (!entries) throw new Error(ICON_CATALOGUE_UNAVAILABLE);
    all = rankMarkdownIcons(entries, query, set);
  } else {
    const entries = loadCached(paths.ofkIcons, parseOfkIcons);
    if (!entries) throw new Error(ICON_CATALOGUE_UNAVAILABLE);
    all = rankOfkIcons(entries, query, set);
  }

  const out: IconSearchResult = {
    target,
    query,
    set,
    total: all.length,
    results: all.slice(0, limit),
  };
  if (all.length === 0) {
    out.message = `No ${target} icons match "${query}". Try a broader or different word${set ? ", or drop the set filter" : ""}.`;
  }
  return out;
}
