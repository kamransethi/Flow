/**
 * File link picker recents, `context.workspaceState`-backed (spec 173).
 *
 * One key holds the workspace-relative paths of the files last picked in any
 * file picker (`/File Link`, `/Image`, link dialog), newest first,
 * de-duplicated, capped at {@link FILE_LINK_RECENTS_LIMIT}. Per workspace, so
 * a path never leaks into another project. Everything read back is sanitized
 * with the shared rules in shared/fileLinkRecents.ts.
 */

import type * as vscode from "vscode";
import {
  addFileLinkRecent,
  sanitizeFileLinkRecents,
} from "../shared/fileLinkRecents";

export const FILE_LINK_RECENTS_STATE_KEY = "flow.fileLinkPicker.recents";

/** Stored recents, sanitized (corrupted entries are dropped). */
export function getFileLinkRecents(context: vscode.ExtensionContext): string[] {
  return sanitizeFileLinkRecents(
    context.workspaceState.get(FILE_LINK_RECENTS_STATE_KEY),
  );
}

/**
 * Records a pick (workspace-relative path) and returns the updated list.
 * An invalid path is ignored; an unchanged list is not rewritten.
 */
export async function recordFileLinkRecent(
  context: vscode.ExtensionContext,
  path: unknown,
): Promise<string[]> {
  const current = getFileLinkRecents(context);
  if (typeof path !== "string") return current;
  const next = addFileLinkRecent(current, path);
  const same =
    next.length === current.length && next.every((p, i) => p === current[i]);
  if (!same) {
    await context.workspaceState.update(FILE_LINK_RECENTS_STATE_KEY, next);
  }
  return next;
}
