/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import * as vscode from "vscode";
import * as path from "path";
import type { GraphDatabase } from "../../core/graph/database";
import { resolveGraphJsonPath } from "../../core/graph/storagePaths";
import { getExtensionConfig } from "../../config/extensionConfig";
import { flashSuccess } from "../notifications";
import { _state, wikilinkDatabases } from "./flowState";
import { fullIndex } from "./flowIndexer";
import { openSheetPanel } from "../../editor/sheetPanel";
import {
  getScopedProjectionContexts,
  getOpenWorkspacePaths,
} from "./flowWikilinkQueries";
import { openGraphPanel } from "./graphPanel";
import { logInfo, logWarn } from "../../core/logger";
import {
  FULL_TEXT_SEARCH_OFF_MESSAGE,
  FULL_TEXT_SEARCH_SETTING_ANCHOR,
} from "../../shared/fullTextSearch";
// getDataDir, getWorkspaceHash removed (no longer needed after JSON storage migration)

/**
 * Register all Flow Knowledge Graph commands.
 * Commands are always registered so VS Code doesn't show "command not found".
 * They check `getDb()` at runtime — if the graph isn't active, they prompt the user.
 */
export function registerFlowCommands(
  _extensionContext: vscode.ExtensionContext,
  getDb: () => GraphDatabase | null,
  getWorkspacePath: () => string | null,
  rebuildFn: () => Promise<void>,
  scanFn: () => Promise<void>,
): vscode.Disposable[] {
  const disposables: vscode.Disposable[] = [];

  function requireGraph(): { db: GraphDatabase; workspacePath: string } | null {
    const db = getDb();
    const workspacePath = getWorkspacePath();
    logInfo(
      "[Flow][Graph]",
      `requireGraph() - db is ${db ? "truthy (type: " + typeof db + ")" : "null/falsy"}`,
    );
    logInfo(
      "[Flow][Graph]",
      `requireGraph() - workspacePath is ${workspacePath || "null/falsy"}`,
    );
    if (!db || !workspacePath) {
      const enabled = getExtensionConfig().indexerEnabled;
      logInfo(
        "[Flow][Graph]",
        `requireGraph() - KG enabled: ${enabled} - showing warning`,
      );
      if (!enabled) {
        vscode.window
          .showWarningMessage(
            'Indexer is disabled. Enable it in Settings → "Indexer: Enabled" and reload.',
            "Open Settings",
          )
          .then((action) => {
            if (action === "Open Settings") {
              vscode.commands.executeCommand("flow.openSettingsPanel", {
                page: "indexer",
                anchor: "indexer.enabled",
              });
            }
          });
      } else {
        vscode.window.showWarningMessage(
          "Knowledge Graph is still initializing. Please try again in a moment.",
        );
      }
      return null;
    }
    logInfo("[Flow][Graph]", "requireGraph() - returning db and workspacePath");
    return { db, workspacePath };
  }

  // Watch graph.json for external writes (e.g. host agents) and reload the
  // in-memory database so MCP queries immediately reflect the new graph without restart.
  {
    const workspacePath =
      getWorkspacePath() ?? vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (workspacePath) {
      const graphJsonPath = resolveGraphJsonPath(workspacePath);
      const watcher = vscode.workspace.createFileSystemWatcher(
        graphJsonPath,
        true,
        false,
        true,
      );
      watcher.onDidChange(() => {
        const db = getDb();
        if (db) {
          db.reload().catch((err: unknown) => {
            logWarn(
              "[Flow][Graph]",
              `graph.json watcher reload failed: ${err instanceof Error ? err.message : err}`,
            );
          });
        }
      });
      disposables.push(watcher);
    }
  }

  disposables.push(
    vscode.commands.registerCommand(
      "flow.knowledgeGraph.rebuildIndex",
      async () => {
        const graph = requireGraph();
        if (!graph) return;

        const start = Date.now();
        await vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: "Knowledge Graph: Rebuilding index...",
            cancellable: false,
          },
          async () => {
            await rebuildFn();
          },
        );
        const count = graph.db.getDocumentCount();
        const elapsed = ((Date.now() - start) / 1000).toFixed(1);
        flashSuccess(
          `Knowledge Graph: Indexed ${count} documents in ${elapsed}s`,
        );
      },
    ),
  );

  disposables.push(
    vscode.commands.registerCommand(
      "flow.knowledgeGraph.quickScan",
      async () => {
        const graph = requireGraph();
        if (!graph) return;

        const start = Date.now();
        await vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: "Knowledge Graph: Scanning for changes...",
            cancellable: false,
          },
          async () => {
            await scanFn();
          },
        );
        const count = graph.db.getDocumentCount();
        const elapsed = ((Date.now() - start) / 1000).toFixed(1);
        flashSuccess(
          `Knowledge Graph: Scan complete — ${count} documents in ${elapsed}s`,
        );
      },
    ),
  );

  disposables.push(
    vscode.commands.registerCommand("flow.knowledgeGraph.search", async () => {
      const graph = requireGraph();
      if (!graph) return;

      if (!getExtensionConfig().indexerFullTextSearch) {
        const openSettings = "Open Settings";
        const choice = await vscode.window.showInformationMessage(
          FULL_TEXT_SEARCH_OFF_MESSAGE,
          openSettings,
        );
        if (choice === openSettings) {
          await vscode.commands.executeCommand("flow.openSettingsPanel", {
            page: "indexer",
            anchor: FULL_TEXT_SEARCH_SETTING_ANCHOR,
          });
        }
        return;
      }

      const query = await vscode.window.showInputBox({
        prompt: "Search across all markdown files (full-text search)",
        placeHolder: "Enter search terms...",
      });
      if (!query) return;

      const results = graph.db.search(query, 20);

      if (results.length === 0) {
        vscode.window.setStatusBarMessage(`No results for "${query}"`, 2000);
        return;
      }

      const picked = await vscode.window.showQuickPick(
        results.map((r) => ({
          label: r.title,
          description: r.path,
          detail: r.snippet,
          result: r,
        })),
        { placeHolder: `${results.length} results for "${query}"` },
      );

      if (picked) {
        const uri = vscode.Uri.file(
          path.join(graph.workspacePath, picked.result.path),
        );
        await vscode.commands.executeCommand("vscode.open", uri);
      }
    }),
  );

  disposables.push(
    vscode.commands.registerCommand("flow.knowledgeGraph.stats", () => {
      const graph = requireGraph();
      if (!graph) return;

      const count = graph.db.getDocumentCount();
      const tags = graph.db.getAllTags();
      const topTags = tags
        .slice(0, 10)
        .map((t) => `#${t.tag} (${t.count})`)
        .join(", ");

      const msg = `Knowledge Graph: ${count} docs, ${tags.length} tags. Top tags: ${topTags || "none"}`;
      vscode.window.setStatusBarMessage(msg, 2000);
    }),
  );

  return disposables;
}

/**
 * Register all Flow commands unconditionally (call from activate, always).
 *
 * This wrapper wires the high-level VS Code commands to the service modules
 * (flowIndexer, flowWikilinkQueries) so that callers only need to import from
 * the flow/index barrel.
 */
export function registerCommands(context: vscode.ExtensionContext): void {
  const cmdDisposables = registerFlowCommands(
    context,
    () => _state.database,
    () => _state.currentWorkspacePath,
    async () => {
      if (_state.currentWorkspacePath) {
        await fullIndex(_state.currentWorkspacePath, { force: true });
      }
    },
    async () => {
      if (_state.currentWorkspacePath) {
        await fullIndex(_state.currentWorkspacePath);
      }
    },
  );
  context.subscriptions.push(...cmdDisposables);

  context.subscriptions.push(
    vscode.commands.registerCommand("flow.knowledgeGraph.openGraph", () => {
      openGraphPanel(
        context,
        () => getScopedProjectionContexts(),
        () => getOpenWorkspacePaths(),
      );
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("flow.openSheets", () => {
      openSheetPanel(
        context,
        () => {
          const ws = _state.currentWorkspacePath;
          return (
            _state.database ?? (ws ? (wikilinkDatabases.get(ws) ?? null) : null)
          );
        },
        () => _state.currentWorkspacePath,
      );
    }),
  );

  // Register wikilinks show-in-graph command (no-op if KG not active)
  context.subscriptions.push(
    vscode.commands.registerCommand("flow.showInGraph", async () => {
      await vscode.commands.executeCommand("flow.knowledgeGraph.openGraph");
    }),
  );
}
