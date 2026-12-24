/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * headingRenameGuardListener — the vscode-facing wrapper around the pure
 * decision logic in `headingRenameGuard.ts`. On saving a Markdown file it
 * diffs the file's headings against the pre-save version: a confident rename
 * whose old anchor is used by other files' backlinks is auto-applied through
 * the Link Integrity Pipeline's apply matrix (no prompt); a removed heading
 * that still has backlinks gets an informational, non-blocking warning. All
 * actions are logged to the shared "Flow" output channel.
 */

import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";
import type { GraphDatabase } from "../../../core/graph/database";
import { getDbWhenReady, GUARD_GRAPH_WAIT_MS } from "../flowState";
import { getFlowOutputChannel } from "../statusBar";
import { getExtensionConfig } from "../../../config/extensionConfig";
import {
  createSaveBurstTracker,
  planHeadingSaveAction,
  type HeadingSaveAction,
  type WikilinkHeadingBacklink,
} from "./headingRenameGuard";
import type { BacklinkHit } from "./linkImpactQuery";
import type { ExtractedHeading } from "../../../core/graph/brokenLinkQuery";
import { PRODUCT } from "../../../shared/productIdentity";
import { logError } from "../../../core/logger";
import { toErrorMessage } from "../../../shared/errorUtils";
import { flashSuccess, showWarningWithActions } from "../../notifications";

const MARKDOWN_EXTENSIONS = new Set([".md", ".markdown"]);
/** Quiet period after an auto-save before its heading diff is evaluated. */
const AUTO_SAVE_SETTLE_MS = 1500;

// Files whose save-time heading action owns the change. The watcher flush
// still indexes them but skips its own heading diff so it never preempts the
// save action or double-reports removals. An entry stays until both the save
// listener settled and the watcher indexed the saved content, so a delayed
// watcher flush after a quick save still cannot double-apply.
interface SaveInFlight {
  pending: number;
  watcherIndexed: boolean;
}
const saveInFlight = new Map<string, SaveInFlight>();

function savePathKey(fsPath: string): string {
  const resolved = path.resolve(fsPath);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

/** True while a save's heading decision (or its watcher indexing) is pending. */
export function isHeadingSaveInFlight(fsPath: string): boolean {
  return saveInFlight.has(savePathKey(fsPath));
}

function markSaveInFlight(fsPath: string): void {
  const key = savePathKey(fsPath);
  const existing = saveInFlight.get(key);
  if (existing) {
    existing.pending++;
    existing.watcherIndexed = false;
  } else {
    saveInFlight.set(key, { pending: 1, watcherIndexed: false });
  }
}

function releaseSaveInFlight(fsPath: string): void {
  const key = savePathKey(fsPath);
  const state = saveInFlight.get(key);
  if (!state) return;
  state.pending = Math.max(0, state.pending - 1);
  if (state.pending === 0 && state.watcherIndexed) saveInFlight.delete(key);
}

/** Called after the watcher flush indexed a changed markdown file. */
export function noteHeadingWatcherIndexed(fsPath: string): void {
  const key = savePathKey(fsPath);
  const state = saveInFlight.get(key);
  if (!state) return;
  state.watcherIndexed = true;
  if (state.pending === 0) saveInFlight.delete(key);
}

function isMarkdownFile(doc: vscode.TextDocument): boolean {
  return (
    doc.uri.scheme === "file" &&
    MARKDOWN_EXTENSIONS.has(path.extname(doc.uri.fsPath).toLowerCase())
  );
}

function relFromWorkspace(absPath: string, workspacePath: string): string {
  return path.relative(workspacePath, absPath).split(path.sep).join("/");
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function readDisk(fsPath: string): string | null {
  try {
    return fs.readFileSync(fsPath, "utf8");
  } catch {
    return null;
  }
}

/** Applies a planned heading action through the shared pipeline apply matrix. */
export type ApplyHeadingAction = (
  workspacePath: string,
  relPath: string,
  action: HeadingSaveAction,
) => Promise<void>;

export function registerHeadingRenameGuard(
  context: vscode.ExtensionContext,
  getDb: (workspacePath: string) => GraphDatabase | undefined,
  applyHeadingAction: ApplyHeadingAction,
): void {
  const tracker = createSaveBurstTracker({
    settleMs: AUTO_SAVE_SETTLE_MS,
    onSettled: (key, baseline, latest) => {
      const uri = vscode.Uri.parse(key);
      void handleSettledSave(uri, baseline, latest, getDb, applyHeadingAction)
        .catch((err) => {
          logError(
            "[LinkIntegrity]",
            `Heading save handling failed: ${toErrorMessage(err)}`,
            { toast: false },
          );
        })
        .finally(() => {
          releaseSaveInFlight(uri.fsPath);
        });
    },
  });

  context.subscriptions.push(
    // The baseline MUST be captured here, not read from the index in
    // did-save: see `createSaveBurstTracker` — the indexer's own save
    // listener may run first and overwrite the old headings.
    vscode.workspace.onWillSaveTextDocument((event) => {
      if (!getExtensionConfig().linkGuardianHeadingRenameRepair) return;
      if (!isMarkdownFile(event.document)) return;
      tracker.willSave(
        event.document.uri.toString(),
        () => readDisk(event.document.uri.fsPath),
        event.reason === vscode.TextDocumentSaveReason.Manual,
      );
    }),
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (!isMarkdownFile(doc)) return;
      if (tracker.didSave(doc.uri.toString(), doc.getText())) {
        markSaveInFlight(doc.uri.fsPath);
      }
    }),
    {
      dispose: () => {
        tracker.dispose();
        saveInFlight.clear();
      },
    },
  );
}

async function handleSettledSave(
  uri: vscode.Uri,
  beforeContent: string,
  afterContent: string,
  getDb: (workspacePath: string) => GraphDatabase | undefined,
  applyHeadingAction: ApplyHeadingAction,
): Promise<void> {
  if (!getExtensionConfig().linkGuardianHeadingRenameRepair) return;
  const workspaceFolder = vscode.workspace.getWorkspaceFolder(uri);
  if (!workspaceFolder) return;
  const workspacePath = workspaceFolder.uri.fsPath;
  const db = await getDbWhenReady(workspacePath, getDb, GUARD_GRAPH_WAIT_MS);
  if (!db) return;

  const savedRelPath = relFromWorkspace(uri.fsPath, workspacePath);
  // Only OTHER files' links are consulted here (see planHeadingSaveAction),
  // and this save doesn't change those rows, so reading the index now is
  // safe regardless of whether the indexer has processed this save yet.
  const action = planHeadingSaveAction({
    beforeContent,
    afterContent,
    savedRelPath,
    workspacePath,
    allLinks: db.getAllMarkdownLinks(),
    allWikilinks: db.getAllWikilinks(),
  });
  if (action.kind === "none") return;
  await applyHeadingAction(workspacePath, savedRelPath, action);
}

/** Logs an applied heading-rename anchor fix and flashes the success toast. */
export function logHeadingAnchorFix(params: {
  changedRelPath: string;
  oldHeading: ExtractedHeading;
  newHeading: ExtractedHeading;
  backlinks: BacklinkHit[];
  wikilinkBacklinks: WikilinkHeadingBacklink[];
  refsFixed: number;
  filesFixed: number;
  /** Optional filter for per-link detail lines (e.g. only applied sources). */
  isApplied?: (sourcePath: string) => boolean;
}): void {
  const {
    changedRelPath,
    oldHeading,
    newHeading,
    backlinks,
    wikilinkBacklinks,
    refsFixed,
    filesFixed,
    isApplied = () => true,
  } = params;
  const output = getFlowOutputChannel();
  output.appendLine(
    `── Heading rename: ${changedRelPath} #${oldHeading.slug} → #${newHeading.slug} ──`,
  );
  for (const hit of backlinks) {
    if (!isApplied(hit.sourcePath)) continue;
    output.appendLine(
      `  ${hit.sourcePath}:${hit.lineNumber}  ${hit.rawTarget}`,
    );
  }
  for (const hit of wikilinkBacklinks) {
    if (!isApplied(hit.sourcePath)) continue;
    output.appendLine(
      `  ${hit.sourcePath}:${hit.lineNumber}  [[${hit.target}${hit.fragment ? `#${hit.fragment}` : ""}]]`,
    );
  }
  output.appendLine(
    `${PRODUCT.shortName}: Fixed ${plural(refsFixed, "anchor")} in ${plural(filesFixed, "file")}.`,
  );
  flashSuccess(
    `Fixed ${plural(refsFixed, "anchor")} in ${plural(filesFixed, "file")}`,
  );
}

/** Logs removed headings that still have backlinks and warns once. */
export async function warnRemovedHeadings(
  changedRelPath: string,
  removed: Array<{
    heading: ExtractedHeading;
    backlinks: BacklinkHit[];
    wikilinkBacklinks?: WikilinkHeadingBacklink[];
  }>,
): Promise<void> {
  const output = getFlowOutputChannel();
  let total = 0;
  for (const { heading, backlinks, wikilinkBacklinks = [] } of removed) {
    const count = backlinks.length + wikilinkBacklinks.length;
    total += count;
    output.appendLine(
      `── Heading removed: ${changedRelPath} #${heading.slug} — ${count} reference(s) now broken ──`,
    );
    for (const hit of backlinks) {
      output.appendLine(
        `  ${hit.sourcePath}:${hit.lineNumber}  ${hit.rawTarget}`,
      );
    }
    for (const hit of wikilinkBacklinks) {
      output.appendLine(
        `  ${hit.sourcePath}:${hit.lineNumber}  [[${hit.target}${hit.fragment ? `#${hit.fragment}` : ""}]]`,
      );
    }
  }
  output.appendLine(
    `${PRODUCT.shortName}: ${plural(total, "link")} now point to a missing heading in ${changedRelPath}.`,
  );

  const subject =
    removed.length === 1
      ? `Heading "${removed[0].heading.text}" was removed from ${path.basename(changedRelPath)}`
      : `${removed.length} headings were removed from ${path.basename(changedRelPath)}`;
  const choice = await showWarningWithActions(
    `${subject} — ${plural(total, "link")} now ${total === 1 ? "points" : "point"} to a missing heading.`,
    "Show Output",
  );
  if (choice === "Show Output") output.show(true);
}
