/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * Known-icon lookup for the unknown-panel-icon lint rule (spec 121, FR-030).
 *
 * Built from the generated `dist/icons/index.json` (spec 121 § C2). The
 * builder is pure; the loaders read the file once per path and cache the
 * result, including a failure. A missing or invalid index yields `null`, and
 * the linter skips the rule rather than flag every icon.
 *
 * No `vscode` import: bundled by both the extension host and the MCP server,
 * each of which passes the path of its own `dist/` directory.
 */

import * as fs from "fs";
import * as path from "path";
import {
  ICON_ASSET_DIR,
  ICON_INDEX_FILE,
  PHOSPHOR_WEIGHTS,
  isIconSetId,
  phosphorWeight,
  type IconRef,
  type IconSetId,
} from "../../shared/iconRef";

export interface IconCatalog {
  isKnownIcon(ref: IconRef): boolean;
}

const INDEX_VERSION = 1;
/** Bit for the regular weight in a Phosphor weights mask. */
const REGULAR_BIT = 1;

function hasWeight(mask: number | undefined, bit: number): boolean {
  return mask !== undefined && (mask & bit) !== 0;
}

/**
 * `index.extra`: per set, full glyph names that render but are not offered
 * in the picker (Iconify aliases and hidden icons — see
 * scripts/lib/iconAssets.js `extraIconNames`). Optional; anything malformed
 * is ignored.
 */
function readExtraNames(index: object): Map<IconSetId, Set<string>> {
  const out = new Map<IconSetId, Set<string>>();
  if (!("extra" in index)) return out;
  const extra = index.extra;
  if (typeof extra !== "object" || extra === null) return out;
  for (const [set, list] of Object.entries(extra)) {
    if (!isIconSetId(set) || !Array.isArray(list)) continue;
    const strings = (list as unknown[]).filter(
      (n): n is string => typeof n === "string",
    );
    out.set(set, new Set(strings));
  }
  return out;
}

/**
 * Builds a catalog from parsed `index.json` content. Returns `null` when the
 * value is not a version-1 index with at least one valid icon tuple.
 * Malformed tuples are skipped.
 */
export function createIconCatalog(index: unknown): IconCatalog | null {
  if (typeof index !== "object" || index === null) return null;
  if (!("version" in index) || index.version !== INDEX_VERSION) return null;
  if (!("icons" in index) || !Array.isArray(index.icons)) return null;

  const names = new Map<IconSetId, Set<string>>();
  /** Phosphor base name → weights mask. */
  const phosphor = new Map<string, number>();
  let count = 0;

  for (const entry of index.icons as unknown[]) {
    if (!Array.isArray(entry)) continue;
    const [set, name, , , mask] = entry as unknown[];
    if (typeof set !== "string" || typeof name !== "string") continue;
    if (!isIconSetId(set)) continue;
    count += 1;
    if (set === "ph") {
      phosphor.set(name, typeof mask === "number" ? mask : 0);
      continue;
    }
    let setNames = names.get(set);
    if (!setNames) {
      setNames = new Set<string>();
      names.set(set, setNames);
    }
    setNames.add(name);
  }
  if (count === 0) return null;

  const extra = readExtraNames(index);

  return {
    isKnownIcon(ref: IconRef): boolean {
      if (extra.get(ref.set)?.has(ref.name)) return true;
      if (ref.set !== "ph") return names.get(ref.set)?.has(ref.name) ?? false;
      // A base name may itself end in a weight word (`traffic-light`).
      if (hasWeight(phosphor.get(ref.name), REGULAR_BIT)) return true;
      const { base, weight } = phosphorWeight(ref.name);
      const bit = 1 << PHOSPHOR_WEIGHTS.indexOf(weight);
      return hasWeight(phosphor.get(base), bit);
    },
  };
}

/** `<distDir>/icons/index.json`. */
export function iconIndexPath(distDir: string): string {
  return path.join(distDir, ICON_ASSET_DIR, ICON_INDEX_FILE);
}

const syncCache = new Map<string, IconCatalog | null>();
const asyncCache = new Map<string, Promise<IconCatalog | null>>();

function parseIndex(text: string): IconCatalog | null {
  try {
    return createIconCatalog(JSON.parse(text));
  } catch {
    return null;
  }
}

/**
 * Reads and caches the catalog at `indexPath` synchronously. For the MCP
 * server, whose tool handlers are synchronous; the extension host uses
 * {@link loadIconCatalog}.
 */
export function loadIconCatalogSync(indexPath: string): IconCatalog | null {
  const cached = syncCache.get(indexPath);
  if (cached !== undefined) return cached;
  let catalog: IconCatalog | null;
  try {
    catalog = parseIndex(fs.readFileSync(indexPath, "utf8"));
  } catch {
    catalog = null;
  }
  syncCache.set(indexPath, catalog);
  return catalog;
}

/** Reads and caches the catalog at `indexPath` without blocking. Never rejects. */
export function loadIconCatalog(
  indexPath: string,
): Promise<IconCatalog | null> {
  const cached = syncCache.get(indexPath);
  if (cached !== undefined) return Promise.resolve(cached);
  let pending = asyncCache.get(indexPath);
  if (!pending) {
    pending = fs.promises.readFile(indexPath, "utf8").then(
      (text) => parseIndex(text),
      () => null,
    );
    pending = pending.then((catalog) => {
      syncCache.set(indexPath, catalog);
      return catalog;
    });
    asyncCache.set(indexPath, pending);
  }
  return pending;
}

/** Test hook: forget every cached catalog. */
export function resetIconCatalogCache(): void {
  syncCache.clear();
  asyncCache.clear();
}
