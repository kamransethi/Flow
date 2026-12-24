/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * deleteGuard — deduped, folder-aware delete impact reports (spec 202 FR-005).
 * Replaces the per-file `onWillDeleteFiles` notification: FlowIndexService
 * feeds every delete event here (including external deletes the watcher sees),
 * and one report is produced per delete event, folding a deleted folder's
 * files into one folder report. Each report is logged with per-link detail to
 * the shared "Flow" output channel; `linkGuardian.warnOnDelete` gates the
 * surfaced notification. No content is ever mutated.
 */

import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import type { GraphDatabase } from "../../../core/graph/database";
import { type MarkdownLinkRecord } from "../../../core/graph/brokenLinkQuery";
import {
  findBacklinksToPath,
  findBacklinksUnderPrefix,
  type BacklinkHit,
} from "./linkImpactQuery";
import { MessageType } from "../../../shared/messageTypes";
import { postToWebview } from "../../../core/postToWebview";
import { getFlowOutputChannel } from "../statusBar";
import { openFileAtLocation } from "../../../core/openFileAtLocation";
import { getActiveWebviewPanel } from "../../../core/activeWebview";
import { getExtensionConfig } from "../../../config/extensionConfig";
import { showWarningWithActions } from "../../notifications";
import { logError } from "../../../core/logger";
import { toErrorMessage } from "../../../shared/errorUtils";

export type DeleteWikilinkRecord = {
  sourcePath: string;
  target: string;
  fragment?: string;
  lineNumber: number;
  context: string;
  resolvedPath: string | null;
};

export interface DeleteImpactReport {
  workspacePath: string;
  /** Workspace-relative deleted file or folded folder, `/`-separated. */
  deletedPath: string;
  isDirectory: boolean;
  impact: BacklinkHit[];
}

/** Computes which markdown files link to `deletedRelPath`, branching on whether it's a directory. */
export function computeDeleteImpact(
  allLinks: MarkdownLinkRecord[],
  deletedRelPath: string,
  isDirectory: boolean,
  workspacePath: string,
): BacklinkHit[] {
  return isDirectory
    ? findBacklinksUnderPrefix(allLinks, deletedRelPath, workspacePath)
    : findBacklinksToPath(allLinks, deletedRelPath, workspacePath);
}

/** Wikilink/embed backlinks that will break when `deletedRelPath` is removed. */
export function computeWikilinkDeleteImpact(
  wikilinks: DeleteWikilinkRecord[],
  deletedRelPath: string,
  isDirectory: boolean,
  workspacePath: string,
): BacklinkHit[] {
  const deletedLower = deletedRelPath.toLowerCase();
  const deletedId = deletedLower.replace(/\.(md|markdown)$/i, "");
  const deletedBase = deletedId.split("/").pop() ?? deletedId;
  const hits: BacklinkHit[] = [];
  for (const w of wikilinks) {
    const target = w.target.toLowerCase();
    const resolved = w.resolvedPath?.toLowerCase() ?? null;
    const matched = isDirectory
      ? (!!resolved &&
          (resolved === deletedLower ||
            resolved.startsWith(`${deletedLower}/`))) ||
        target.startsWith(`${deletedId}/`)
      : resolved === deletedLower ||
        (!resolved &&
          (target === deletedBase ||
            target === deletedId ||
            target.endsWith(`/${deletedId}`) ||
            deletedId.endsWith(`/${target}`)));
    if (!matched) continue;
    hits.push({
      sourcePath: w.sourcePath,
      rawTarget: `[[${w.target}${w.fragment ? `#${w.fragment}` : ""}]]`,
      lineNumber: w.lineNumber,
      context: w.context,
      resolvedAbsolutePath:
        w.resolvedPath !== null
          ? path.resolve(workspacePath, w.resolvedPath)
          : path.resolve(workspacePath, deletedRelPath),
    });
  }
  return hits;
}

function normalizeRel(relPath: string): string {
  return relPath.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
}

function defaultPathExists(
  workspacePath: string,
): (relPath: string) => boolean {
  return (relPath) => {
    try {
      return fs.existsSync(path.resolve(workspacePath, ...relPath.split("/")));
    } catch {
      return false;
    }
  };
}

/**
 * The missing folder a deleted file belongs to (ascending while the parent is
 * gone too), or null when its folder still exists on disk.
 */
function missingFolderRoot(
  relPath: string,
  pathExists: (relPath: string) => boolean,
): string | null {
  const normalized = normalizeRel(relPath);
  let dir = path.posix.dirname(normalized);
  if (!dir || dir === "." || dir === "/") return null;
  if (pathExists(dir)) return null;
  while (dir.includes("/")) {
    const parent = path.posix.dirname(dir);
    if (!parent || parent === "." || parent === "/") break;
    if (pathExists(parent)) break;
    dir = parent;
  }
  return dir;
}

/**
 * Builds one deduped impact report per delete event outcome. Deleted paths
 * that still exist (atomic delete+recreate of the same path) are ignored;
 * paths under a folder that is gone fold into one directory report. Links
 * sourced from files deleted in the same batch are excluded, and duplicate
 * hits are collapsed.
 */
export function buildDeleteImpactReports(
  workspacePath: string,
  allLinks: MarkdownLinkRecord[],
  wikilinks: DeleteWikilinkRecord[],
  deletedRelPaths: string[],
  pathExists: (relPath: string) => boolean = defaultPathExists(workspacePath),
): DeleteImpactReport[] {
  const unique = new Map<string, string>();
  for (const relPath of deletedRelPaths) {
    const normalized = normalizeRel(relPath);
    if (!normalized) continue;
    unique.set(normalized.toLowerCase(), normalized);
  }
  const gone = [...unique.values()].filter((relPath) => !pathExists(relPath));
  if (gone.length === 0) return [];
  const deletedKeys = new Set(gone.map((relPath) => relPath.toLowerCase()));

  interface Group {
    path: string;
    isDirectory: boolean;
  }
  const groups = new Map<string, Group>();
  for (const relPath of gone) {
    const folder = missingFolderRoot(relPath, pathExists);
    const key = folder
      ? `dir:${folder.toLowerCase()}`
      : `file:${relPath.toLowerCase()}`;
    if (groups.has(key)) continue;
    groups.set(
      key,
      folder
        ? { path: folder, isDirectory: true }
        : { path: relPath, isDirectory: false },
    );
  }

  const reports: DeleteImpactReport[] = [];
  for (const group of groups.values()) {
    const impact = [
      ...computeDeleteImpact(
        allLinks,
        group.path,
        group.isDirectory,
        workspacePath,
      ),
      ...computeWikilinkDeleteImpact(
        wikilinks,
        group.path,
        group.isDirectory,
        workspacePath,
      ),
    ].filter(
      (hit) =>
        !deletedKeys.has(hit.sourcePath.toLowerCase()) &&
        pathExists(normalizeRel(hit.sourcePath)),
    );
    reports.push({
      workspacePath,
      deletedPath: group.path,
      isDirectory: group.isDirectory,
      impact,
    });
  }
  return reports;
}

/** Bound on remembered reports so a long session never grows unbounded. */
const MAX_RECENT_REPORTS = 500;
/**
 * A deleted folder can report from an immediate resource event and a later
 * markdown correlation flush; the same path within this span is one report.
 */
const REPORT_DEDUPE_MS = 5_000;
const recentReports = new Map<string, number>();

function reportKey(report: DeleteImpactReport): string {
  return [
    report.workspacePath,
    report.deletedPath.toLowerCase(),
    report.isDirectory ? "dir" : "file",
  ].join("\u0002");
}

function freshReports(
  reports: DeleteImpactReport[],
  now: number = Date.now(),
): DeleteImpactReport[] {
  for (const [key, at] of recentReports) {
    if (now - at >= REPORT_DEDUPE_MS) recentReports.delete(key);
  }
  return reports.filter((report) => {
    const key = reportKey(report);
    if (recentReports.has(key)) return false;
    recentReports.set(key, now);
    if (recentReports.size > MAX_RECENT_REPORTS) {
      const oldest = recentReports.keys().next().value;
      if (oldest !== undefined) recentReports.delete(oldest);
    }
    return true;
  });
}

/**
 * Logs and surfaces the delete impact for newly deleted paths. Logging always
 * happens when backlinks are affected; the warning notification is gated by
 * `linkGuardian.warnOnDelete`. Call before pruning the deleted docs so their
 * backlinks are still readable in the graph.
 */
export function reportDeleteImpacts(
  workspacePath: string,
  db: Pick<GraphDatabase, "getAllMarkdownLinks" | "getAllWikilinks">,
  deletedRelPaths: string[],
): void {
  const reports = freshReports(
    buildDeleteImpactReports(
      workspacePath,
      db.getAllMarkdownLinks(),
      db.getAllWikilinks(),
      deletedRelPaths,
    ).filter((report) => report.impact.length > 0),
  );
  if (reports.length === 0) return;

  const output = getFlowOutputChannel();
  for (const report of reports) {
    const count = report.impact.length;
    output.appendLine(
      `── Deleted: ${report.deletedPath} — ${count} reference(s) now broken ──`,
    );
    for (const hit of report.impact) {
      output.appendLine(
        `  ${hit.sourcePath}:${hit.lineNumber}  ${hit.rawTarget}`,
      );
    }
  }

  if (!getExtensionConfig().linkGuardianWarnOnDelete) return;
  for (const report of reports) {
    void notifyDeleteImpact(report).catch((err: unknown) => {
      logError(
        "deleteGuard",
        `Delete notification failed for ${report.deletedPath}: ${toErrorMessage(err)}`,
        { toast: false },
      );
    });
  }
}

async function notifyDeleteImpact(report: DeleteImpactReport): Promise<void> {
  const linkCount = report.impact.length;
  const choice = await showWarningWithActions(
    `"${path.posix.basename(report.deletedPath)}" was deleted — ${linkCount} link${linkCount === 1 ? "" : "s"} now broken.`,
    "Show details",
  );
  if (choice !== "Show details") return;

  const webview = getActiveWebviewPanel()?.webview;
  if (webview) {
    await postToWebview(webview, MessageType.OPEN_DELETE_IMPACT_DIALOG, {
      deletedPath: report.deletedPath,
      affected: report.impact.map((h) => ({
        sourcePath: h.sourcePath,
        lineNumber: h.lineNumber,
        context: h.context,
      })),
    });
    return;
  }

  await showDeleteImpactQuickPick(report.impact, report.workspacePath);
}

/**
 * "Show details" fallback when no markdown editor is currently open — the
 * notification isn't tied to any specific editor tab, so it can't assume
 * the rich webview dialog is available to render into.
 */
async function showDeleteImpactQuickPick(
  impact: BacklinkHit[],
  workspacePath: string,
): Promise<void> {
  const picked = await vscode.window.showQuickPick(
    impact.map((h) => ({
      label: h.sourcePath,
      description: `line ${h.lineNumber}`,
      detail: h.context,
      hit: h,
    })),
    {
      placeHolder: "Files with a now-broken reference — select one to open it",
    },
  );
  if (!picked) return;
  await openFileAtLocation(
    workspacePath,
    picked.hit.sourcePath,
    picked.hit.lineNumber,
  );
}
