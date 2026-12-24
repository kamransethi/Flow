/**
 * File link picker recents rules (spec 173), shared by the host store
 * (`services/fileLinkRecents.ts`) and the handler that records picks.
 * Pure functions. Entries are workspace-relative paths (`//<root>/<rel>` for
 * a second workspace root), newest first.
 */

/** Most-recently-picked files kept per workspace. */
export const FILE_LINK_RECENTS_LIMIT = 50;

const MAX_PATH_LENGTH = 1024;

/** A usable workspace-relative path: no absolute path, no `..` segment. */
export function isValidRecentPath(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.length === 0 || value.length > MAX_PATH_LENGTH) return false;
  if (value.includes("\\") || value.includes("\0")) return false;
  if (value.startsWith("/") && !value.startsWith("//")) return false;
  if (/^[a-z]:/i.test(value)) return false;
  return !value.split("/").some((seg) => seg === "..");
}

/**
 * Normalizes an untrusted value (workspaceState, a message payload) into a
 * recents list: valid paths, de-duplicated, capped.
 */
export function sanitizeFileLinkRecents(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (!isValidRecentPath(item) || out.includes(item)) continue;
    out.push(item);
    if (out.length === FILE_LINK_RECENTS_LIMIT) break;
  }
  return out;
}

/** Moves `path` to the front (MRU). An invalid path leaves the list as is. */
export function addFileLinkRecent(
  paths: readonly string[],
  path: string,
): string[] {
  if (!isValidRecentPath(path)) return [...paths];
  return [path, ...paths.filter((p) => p !== path)].slice(
    0,
    FILE_LINK_RECENTS_LIMIT,
  );
}
