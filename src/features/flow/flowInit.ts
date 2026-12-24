/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * flowInit — lifecycle functions for the Flow knowledge-graph feature.
 *
 * Owns: initialize, initializeForWikilinks, deactivate, and the private
 * openWikilinkFolder helper.
 */

import * as vscode from "vscode";
import { GraphDatabase } from "../../core/graph/database";
import { hostEngineOptions } from "./engineOptions";
import { clearGitIgnoreCache } from "./gitIgnore";
import { getConfiguredGraphFileTypes } from "./config";
import { scheduleBackgroundReindex, fullIndex } from "./flowIndexer";
import { flowIndexService } from "./flowIndexService";
import { onDidActiveDocumentChange } from "../../core/activeWebview";
import { eventBus } from "../../core/eventBus";
import {
  _state,
  wikilinkDatabases,
  notifyWikilinkChange,
  getOrOpenGraph,
  forgetGraphLoad,
} from "./flowState";
import { logError, logInfo } from "../../core/logger";

// ── Private helpers ───────────────────────────────────────────────────────────

/** The workspace's graph, loaded once however many callers ask (spec 172). */
function openGraph(workspacePath: string): Promise<GraphDatabase> {
  return getOrOpenGraph(workspacePath, async () => {
    const db = new GraphDatabase(hostEngineOptions());
    await db.open(workspacePath);
    return db;
  });
}

async function openWikilinkFolder(workspacePath: string): Promise<void> {
  // Re-use existing KG _state.database if already open for this workspace
  if (_state.currentWorkspacePath === workspacePath && _state.database) {
    wikilinkDatabases.set(workspacePath, _state.database);
    return;
  }
  if (wikilinkDatabases.has(workspacePath)) {
    return; // already open
  }
  // Shared with initialize(): the persisted graph.json loads once, without
  // blocking the host; search bodies follow in the background.
  const db = await openGraph(workspacePath);
  if (wikilinkDatabases.has(workspacePath)) return; // registered meanwhile
  wikilinkDatabases.set(workspacePath, db);
  // Emit immediately so listeners (editor webviews) receive the cached index
  // right away, without waiting for the background scan below.
  notifyWikilinkChange();
  // Kick off a background scan to pick up any file changes since last session.
  // This does NOT block the caller — wikilinks remain usable during the scan.
  scheduleBackgroundReindex(workspacePath, db);
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Initialize the always-on wikilink indexer for all workspace folders.
 * Call from extension.ts activate() unconditionally (not gated on KG flag).
 */
export async function initializeForWikilinks(
  context: vscode.ExtensionContext,
): Promise<void> {
  const folders = vscode.workspace.workspaceFolders ?? [];
  for (const folder of folders) {
    await openWikilinkFolder(folder.uri.fsPath);
    flowIndexService.ensureWatching(folder.uri.fsPath);
  }
  eventBus.emit({
    type: "flow:scope-changed",
    workspacePaths: folders.map((folder) => folder.uri.fsPath),
    reason: "initialize",
  });

  // Track workspace folder additions/removals
  context.subscriptions.push(
    vscode.workspace.onDidChangeWorkspaceFolders(async (event) => {
      // Flush stale cached git-ignore results from previous workspace layout
      clearGitIgnoreCache();
      // Index all added folders before any graph refresh to avoid partial state
      for (const folder of event.added) {
        await openWikilinkFolder(folder.uri.fsPath);
        flowIndexService.ensureWatching(folder.uri.fsPath);
      }
      // Remove databases for folders that are no longer in the workspace
      const openPaths = new Set(
        (vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath),
      );
      for (const [fp, db] of wikilinkDatabases.entries()) {
        if (!openPaths.has(fp)) {
          if (db && db !== _state.database) {
            db.close();
          }
          wikilinkDatabases.delete(fp);
          forgetGraphLoad(fp);
          flowIndexService.stopWatching(fp);
        }
      }
      notifyWikilinkChange();
      // Single broadcast covers all additions and removals — graph gets one clean refresh
      eventBus.emit({
        type: "flow:scope-changed",
        workspacePaths: Array.from(openPaths),
        reason: "workspace-folders-changed",
      });
    }),
  );

  // Subscribe to the event bus for file rename → Link Integrity Pipeline.
  // The pipeline guards both paths synchronously (so the raw watcher's shadow
  // delete+create events are swallowed) and deduplicates this source with
  // `onDidRenameFiles` and the watcher correlator.
  const unsubRename = eventBus.on("document:renamed", (e) => {
    void flowIndexService.submitMoves([
      {
        workspacePath: e.workspacePath,
        oldFsPath: e.oldUri.fsPath,
        newFsPath: e.newUri.fsPath,
        source: "document",
      },
    ]);
  });
  context.subscriptions.push({ dispose: unsubRename });

  context.subscriptions.push(
    onDidActiveDocumentChange((uri) => {
      eventBus.emit({
        type: "flow:active-document-changed",
        uri: uri?.toString() ?? null,
      });
    }),
  );
}

/**
 * Initialize the Knowledge Graph system.
 * Call from extension.ts activate() when the feature flag is enabled.
 */
export async function initialize(
  _context: vscode.ExtensionContext,
): Promise<void> {
  const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
  if (!workspaceFolder) return;

  const workspacePath = workspaceFolder.uri.fsPath;
  _state.currentWorkspacePath = workspacePath;

  // Start (or join) the single graph load before the first await so a
  // concurrent initializeForWikilinks() shares it instead of loading again.
  const existingDb = wikilinkDatabases.get(workspacePath);
  const dbLoad = existingDb
    ? Promise.resolve(existingDb)
    : openGraph(workspacePath).then((db) => {
        // Set in the same tick the load resolves, so the wikilink path's
        // scheduleBackgroundReindex() sees the KG owns this instance.
        if (_state.currentWorkspacePath === workspacePath) _state.database = db;
        return db;
      });
  dbLoad.catch(() => undefined); // handled below, after setContext

  // Initial state push
  _state.progressState.phase = "idle";
  _state.onProgressPush?.();

  // Set context key so the Backlinks view becomes visible
  await vscode.commands.executeCommand(
    "setContext",
    "flow.knowledgeGraph.active",
    true,
  );

  // 1. Await the shared graph load.
  try {
    _state.database = await dbLoad;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logError("[Flow][Graph]", `initialize() - database open failed: ${msg}`, {
      toast: false,
    });
    _state.database = null;
    return;
  }
  // Register so initializeForWikilinks() can reuse it if it runs after us.
  if (!wikilinkDatabases.has(workspacePath)) {
    wikilinkDatabases.set(workspacePath, _state.database);
  }

  // 2. Start file watching via the shared FlowIndexService. This is the same
  // watcher instance the always-on wikilink indexer uses for this workspace
  // (ensureWatching is idempotent/additive) — previously this ran its own
  // separate FlowWatcher, so every .md change fired twice against the same
  // GraphDatabase and raced the wikilink watcher's handling of the same event.
  const fileTypes = getConfiguredGraphFileTypes();
  flowIndexService.ensureWatching(workspacePath, fileTypes);

  // 4. Run initial full index
  await fullIndex(workspacePath);

  // 5. Listen for setting changes
  _state.disposables.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (
        e.affectsConfiguration("flow.indexer.enabled") ||
        e.affectsConfiguration("flow.indexer.indexedFileTypes") ||
        e.affectsConfiguration("flow.indexer.skipHiddenFolders")
      ) {
        vscode.window
          .showInformationMessage(
            "Indexer setting changed. Reload window to apply.",
            "Reload",
          )
          .then((action) => {
            if (action === "Reload") {
              vscode.commands.executeCommand("workbench.action.reloadWindow");
            }
          });
      }
    }),
  );

  const count = _state.database.getDocumentCount();
  logInfo(
    "[Flow][Graph]",
    `Knowledge Graph initialized: ${count} documents indexed`,
  );
}

/**
 * Clean up on extension deactivation.
 */
export function deactivate(): void {
  for (const d of _state.disposables) {
    d.dispose();
  }
  _state.disposables = [];
  flowIndexService.dispose();

  const mainDb = _state.database;
  _state.database = null;
  mainDb?.close();

  // Close wikilink databases that are not shared with the KG _state.database
  for (const [, db] of wikilinkDatabases) {
    if (db !== mainDb) {
      db.close();
    }
  }
  wikilinkDatabases.clear();
  forgetGraphLoad();
}
