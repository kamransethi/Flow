import * as path from "path";
import { pathStyleFor } from "../../../core/graph/pathStyle";
import {
  type MarkdownLinkRecord,
  resolveLocalHrefPath,
} from "../../../core/graph/brokenLinkQuery";

export interface BacklinkHit extends MarkdownLinkRecord {
  resolvedAbsolutePath: string;
}

/** Links whose resolved target is exactly `targetRelPath` (case-insensitive, filesystem-standard). */
export function findBacklinksToPath(
  links: MarkdownLinkRecord[],
  targetRelPath: string,
  workspacePath: string,
): BacklinkHit[] {
  const targetAbs = pathStyleFor(workspacePath, targetRelPath)
    .resolve(workspacePath, targetRelPath)
    .toLowerCase();
  const hits: BacklinkHit[] = [];
  for (const link of links) {
    const resolved = resolveLocalHrefPath(
      link.rawTarget,
      link.sourcePath,
      workspacePath,
    );
    if (resolved && resolved.toLowerCase() === targetAbs) {
      hits.push({ ...link, resolvedAbsolutePath: resolved });
    }
  }
  return hits;
}

/**
 * Links whose resolved target falls anywhere under `folderRelPath`, or
 * points at the folder itself — for folder moves. A bare folder link (e.g.
 * `[docs](./docs/)` or `[docs](./docs)`, with no trailing separator) resolves
 * to exactly the folder path, which is neither longer than nor nested under
 * `prefix`, so it needs its own equality check alongside the startsWith.
 */
export function findBacklinksUnderPrefix(
  links: MarkdownLinkRecord[],
  folderRelPath: string,
  workspacePath: string,
): BacklinkHit[] {
  const p = pathStyleFor(workspacePath, folderRelPath);
  const targetAbs = p.resolve(workspacePath, folderRelPath).toLowerCase();
  const prefix = targetAbs + (p === path.posix ? "/" : "\\");
  const hits: BacklinkHit[] = [];
  for (const link of links) {
    const resolved = resolveLocalHrefPath(
      link.rawTarget,
      link.sourcePath,
      workspacePath,
    );
    if (!resolved) continue;
    const resolvedLower = resolved.toLowerCase();
    if (resolvedLower === targetAbs || resolvedLower.startsWith(prefix)) {
      hits.push({ ...link, resolvedAbsolutePath: resolved });
    }
  }
  return hits;
}
