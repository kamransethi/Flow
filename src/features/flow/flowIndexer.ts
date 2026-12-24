/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * flowIndexer — file indexing and rename-rewrite logic for the Flow feature.
 *
 * Owns: fullIndex, scheduleBackgroundReindex, handleDocumentRename, and all
 * private helpers they rely on. Incremental per-file re-indexing (on save /
 * file-system change) is owned by FlowIndexService (flowIndexService.ts),
 * which calls indexMarkdownFileForWikilinks()/indexGraphResourceFileForWikilinks()
 * from this file rather than duplicating the parse+store logic.
 */

import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";
import { GraphDatabase } from "../../core/graph/database";
import {
  isPathGitIgnored,
  checkPathsGitIgnored,
  findGitRoot,
} from "./gitIgnore";
import {
  isGraphPathExcluded,
  getGraphIndexExcludeGlob,
  buildGraphGlobPatterns,
  getConfiguredGraphFileTypes,
} from "./config";
import {
  parseDocumentFile,
  indexDocumentContent,
} from "../../core/graph/indexer";
import {
  indexVaultFiles,
  readForIndexFile,
} from "../../core/graph/vaultIndexer";
import { logWarn, logError, logInfo } from "../../core/logger";
import {
  isBinaryGraphPath,
  isGraphImagePath,
  WIKILINK_GRAPH_RESOURCE_EXTENSIONS,
} from "../../core/graph/graphFileTypes";
import { eventBus } from "../../core/eventBus";
import { _state, wikilinkDatabases, notifyWikilinkChange } from "./flowState";

// ── Private helpers ───────────────────────────────────────────────────────────

export async function indexMarkdownFileForWikilinks(
  db: GraphDatabase,
  workspacePath: string,
  fsPath: string,
  includeProperties = false,
  ignoreChecked = false,
): Promise<void> {
  try {
    // Skip files ignored by git (the batch scan has already checked)
    if (!ignoreChecked && (await isPathGitIgnored(workspacePath, fsPath))) {
      return;
    }

    const content = await fs.promises.readFile(fsPath, "utf-8");
    const relPath = path
      .relative(workspacePath, fsPath)
      .split(path.sep)
      .join("/");

    // Skip files whose content hasn't changed since last index.
    const hash = crypto.createHash("sha256").update(content).digest("hex");
    if (db.getDocumentHash(relPath) === hash) {
      return;
    }

    indexDocumentContent(db, relPath, content, hash, includeProperties);
  } catch {
    // Skip unreadable files
  }
}

export async function indexGraphResourceFileForWikilinks(
  db: GraphDatabase,
  workspacePath: string,
  fsPath: string,
  ignoreChecked = false,
): Promise<void> {
  try {
    // Skip files ignored by git (the batch scan has already checked)
    if (!ignoreChecked && (await isPathGitIgnored(workspacePath, fsPath))) {
      return;
    }

    const relPath = path
      .relative(workspacePath, fsPath)
      .split(path.sep)
      .join("/");
    const { content, hash } = await readForIndexFile(fsPath, relPath);
    const parsed = parseDocumentFile(content, relPath);
    db.upsertDocument(
      relPath,
      parsed.title,
      isBinaryGraphPath(relPath) || isGraphImagePath(relPath) ? hash : "",
      parsed.aliases,
    );
  } catch {
    // Skip unreadable files
  }
}

/** Let the event loop run between files so a big scan never freezes the host. */
const yieldToEventLoop = (): Promise<void> =>
  new Promise((resolve) => setImmediate(resolve));

/**
 * Git-ignore status for many files with one `git check-ignore` per git root
 * (spec 172 C.1), not one spawn per file. A failed check means "not ignored".
 */
async function batchIgnoredStatus(
  fsPaths: string[],
): Promise<Map<string, boolean>> {
  const status = new Map<string, boolean>();
  const byRoot = new Map<string | null, string[]>();
  for (const fp of fsPaths) {
    const root = findGitRoot(fp);
    const list = byRoot.get(root);
    if (list) list.push(fp);
    else byRoot.set(root, [fp]);
  }
  for (const [root, list] of byRoot) {
    if (!root) {
      for (const fp of list) status.set(fp, false);
      continue;
    }
    for (const [fp, ignored] of await checkPathsGitIgnored(root, list)) {
      status.set(fp, ignored);
    }
  }
  return status;
}

/** True when the file is not newer than its last index (no read needed). */
async function unchangedSinceIndex(
  db: GraphDatabase,
  workspacePath: string,
  fsPath: string,
): Promise<boolean> {
  const relPath = path
    .relative(workspacePath, fsPath)
    .split(path.sep)
    .join("/");
  const indexedAt = db.getDocumentIndexedAt(relPath);
  if (indexedAt <= 0) return false;
  try {
    return (await fs.promises.stat(fsPath)).mtimeMs <= indexedAt;
  } catch {
    return false;
  }
}

async function indexGraphResourceFilesForWikilinks(
  workspacePath: string,
  db: GraphDatabase,
): Promise<void> {
  for (const ext of WIKILINK_GRAPH_RESOURCE_EXTENSIONS) {
    const files = await vscode.workspace.findFiles(
      new vscode.RelativePattern(workspacePath, `**/*${ext}`),
      getGraphIndexExcludeGlob(),
    );
    const paths = files.map((f) => f.fsPath);
    const ignored = await batchIgnoredStatus(paths);
    for (const fsPath of paths) {
      if (ignored.get(fsPath)) continue;
      if (!(await unchangedSinceIndex(db, workspacePath, fsPath))) {
        await indexGraphResourceFileForWikilinks(
          db,
          workspacePath,
          fsPath,
          true,
        );
      }
      await yieldToEventLoop();
    }
  }
}

async function indexAllMarkdownForWikilinks(
  workspacePath: string,
  db: GraphDatabase,
): Promise<void> {
  const mdFiles = await vscode.workspace.findFiles(
    new vscode.RelativePattern(workspacePath, "**/*.md"),
    getGraphIndexExcludeGlob(),
  );
  const paths = mdFiles.map((f) => f.fsPath);
  const ignored = await batchIgnoredStatus(paths);
  for (const fsPath of paths) {
    if (ignored.get(fsPath)) continue;
    if (!(await unchangedSinceIndex(db, workspacePath, fsPath))) {
      await indexMarkdownFileForWikilinks(
        db,
        workspacePath,
        fsPath,
        false,
        true,
      );
    }
    await yieldToEventLoop();
  }
  await indexGraphResourceFilesForWikilinks(workspacePath, db);
  db.resolveLinks();
  db.saveNow();
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Fire-and-forget background reindex. Runs indexAllMarkdownForWikilinks on the
 * next event-loop tick so the caller returns immediately. When the scan
 * finishes it notifies all wikilink listeners (editor webviews) so they
 * receive an updated index without the user ever being blocked.
 *
 * If the KG initialize() runs for the same workspace, it will reuse the same
 * _state.database instance and run its own fullIndex(). In that case the background
 * scan here is redundant — we skip it to avoid duplicating 556-file work.
 */
export function scheduleBackgroundReindex(
  workspacePath: string,
  db: GraphDatabase,
): void {
  setImmediate(async () => {
    // If KG has taken over and is running fullIndex on the same _state.database,
    // skip the wikilink-only scan to avoid duplicate work on the same instance.
    if (
      _state.database === db &&
      _state.currentWorkspacePath === workspacePath
    ) {
      logInfo(
        "[Flow][Graph]",
        `Background wikilink reindex skipped — KG fullIndex will cover it`,
      );
      return;
    }
    try {
      await indexAllMarkdownForWikilinks(workspacePath, db);
      notifyWikilinkChange();
      eventBus.emit({
        type: "graph:reindexed",
        workspacePath,
        documentCount: 0,
        source: "wikilink",
      });
    } catch (err) {
      logError(
        "[Flow][Graph]",
        `Background reindex failed: ${err instanceof Error ? err.message : err}`,
        { toast: false },
      );
    }
  });
}

/**
 * Handle a file rename event: re-index the file under its new path and drop
 * the old path from the graph. Workspace link rewriting is owned by the rename
 * guard's single confirmed plan (linkGuardian/renameGuard.ts).
 */
export async function handleDocumentRename(
  workspacePath: string,
  oldFsPath: string,
  newFsPath: string,
  _oldIdentifier: string,
  _newIdentifier: string,
): Promise<void> {
  const db = wikilinkDatabases.get(workspacePath);
  if (!db) return;

  // 1. Re-index the renamed file under its new path
  await indexMarkdownFileForWikilinks(db, workspacePath, newFsPath);

  // 2. Remove the old path entry from the _state.database
  const oldRelPath = path
    .relative(workspacePath, oldFsPath)
    .split(path.sep)
    .join("/");
  db.deleteDocument(oldRelPath);

  // Link rebuilding is owned by the rename guard's single confirmed plan
  // (renameGuard.ts), so a rename never rewrites files silently here.
  // 3. Resolve links and notify
  db.resolveLinks();
  db.saveNow();
  notifyWikilinkChange();
  eventBus.emit({
    type: "graph:reindexed",
    workspacePath,
    documentCount: 0,
    source: "wikilink",
  });
}

/**
 * Full re-index of all configured Knowledge Graph file types in the workspace.
 */
export async function fullIndex(
  workspacePath: string,
  options?: { force?: boolean },
): Promise<void> {
  if (!_state.database) return;
  const forceReindex = options?.force === true;
  const indexStartTime = Date.now();
  logInfo("[Flow][Graph]", `Starting full index for: ${workspacePath}`);

  const fileTypes = getConfiguredGraphFileTypes();
  const patterns = buildGraphGlobPatterns(fileTypes);
  const filesByPath = new Map<string, string>();
  const foundFiles: Array<{ fsPath: string; relPath: string }> = [];
  for (const pattern of patterns) {
    logInfo("[Flow][Graph]", `Searching for pattern: ${pattern}`);
    const found = await vscode.workspace.findFiles(
      new vscode.RelativePattern(workspacePath, pattern),
      getGraphIndexExcludeGlob(),
    );
    logInfo(
      "[Flow][Graph]",
      `Found ${found.length} files for pattern ${pattern}`,
    );
    for (const fileUri of found) {
      const relPath = path
        .relative(workspacePath, fileUri.fsPath)
        .split(path.sep)
        .join("/");
      if (isGraphPathExcluded(relPath)) continue;
      if (filesByPath.has(fileUri.fsPath)) continue;
      filesByPath.set(fileUri.fsPath, relPath);
      foundFiles.push({ fsPath: fileUri.fsPath, relPath });
    }
  }
  logInfo("[Flow][Graph]", `Total files to index: ${foundFiles.length}`);

  _state.progressState.phase = "indexing";
  _state.progressState.indexTotal = foundFiles.length;
  _state.progressState.indexDone = 0;
  _state.onProgressPush?.();

  // Pre-compute git ignore status in batches to avoid spawning a subprocess per file.
  const ignoredStatus = new Map<string, boolean>();
  try {
    const filesByGitRoot = new Map<string | null, string[]>();
    for (const file of foundFiles) {
      const gitRoot = findGitRoot(file.fsPath);
      if (!filesByGitRoot.has(gitRoot)) filesByGitRoot.set(gitRoot, []);
      filesByGitRoot.get(gitRoot)!.push(file.fsPath);
    }
    logInfo(
      "[Flow][Graph]",
      `Batch-checking ignore status for ${filesByGitRoot.size} git repository/ies`,
    );
    for (const [gitRoot, filePaths] of filesByGitRoot) {
      if (!gitRoot) {
        for (const fp of filePaths) ignoredStatus.set(fp, false);
        continue;
      }
      const batchResult = await checkPathsGitIgnored(gitRoot, filePaths);
      for (const [fp, ignored] of batchResult) ignoredStatus.set(fp, ignored);
    }
    logInfo("[Flow][Graph]", `Batch ignore check complete`);
  } catch (err) {
    logWarn(
      "[Flow][Graph]",
      `Batch ignore check failed, falling back to per-file checks: ${err instanceof Error ? err.message : err}`,
    );
  }

  const indexable: Array<{ relPath: string; fsPath: string }> = [];
  for (const file of foundFiles) {
    const ignored = ignoredStatus.has(file.fsPath)
      ? ignoredStatus.get(file.fsPath)!
      : await isPathGitIgnored(workspacePath, file.fsPath);
    if (!ignored) indexable.push(file);
  }
  _state.progressState.indexTotal = indexable.length;

  try {
    await indexVaultFiles(_state.database, workspacePath, indexable, {
      force: forceReindex,
      includeProperties: true,
      onProgress: (done) => {
        _state.progressState.indexDone = done;
        if (done > 0 && done % 10 === 0) _state.onProgressPush?.();
      },
      onFileError: (relPath, err) => {
        logWarn(
          "[Flow][Graph]",
          `File failed to index - ${relPath}: ${err.message}`,
        );
      },
    });
    logInfo("[Flow][Graph]", `resolveLinks() completed`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const rel = (err as { indexContext?: string }).indexContext;
    logError(
      "[Flow][Graph]",
      `Index error${rel ? ` at ${rel}` : ""}: ${message}`,
      { toast: false },
    );
    _state.onError?.(message);
    _state.progressState.phase = "idle";
    _state.onProgressPush?.();
    try {
      _state.database.commit();
    } catch {
      /* ignore */
    }
    throw err;
  }

  const totalTime = Date.now() - indexStartTime;
  logInfo(
    "[Flow][Graph]",
    `Index complete: ${_state.progressState.indexDone} files in ${totalTime}ms (${Math.round((_state.progressState.indexDone / Math.max(1, totalTime)) * 1000)} files/sec)`,
  );
  _state.progressState.indexDone = _state.progressState.indexTotal;
  _state.database.saveNow();
  notifyWikilinkChange();
  eventBus.emit({
    type: "graph:reindexed",
    workspacePath,
    documentCount: 0,
    source: "kg-full",
  });
  _state.progressState.phase = "ready";
  _state.onProgressPush?.();
}

/**
 * React to the full-text search setting changing at runtime (spec 172 B1).
 * On: background forced reindex so text is stored. Off: drop bodies from
 * every open graph; the next save deletes search.json.
 */
export function applyFullTextSearchSetting(enabled: boolean): void {
  if (enabled) {
    const wp = _state.currentWorkspacePath;
    if (!_state.database || !wp) return;
    fullIndex(wp, { force: true }).catch((err) =>
      logError(
        "[Flow][Graph]",
        `Full-text reindex failed: ${err instanceof Error ? err.message : err}`,
        { toast: false },
      ),
    );
    return;
  }
  const open = new Set<GraphDatabase>(wikilinkDatabases.values());
  if (_state.database) open.add(_state.database);
  for (const db of open) db.clearFullText();
}
