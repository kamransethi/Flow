import * as vscode from "vscode";
import type { FeatureActivator } from "../../core/featureActivator";
import {
  getExtensionConfig,
  onConfigChange,
} from "../../config/extensionConfig";
import * as FlowGraph from "../flow/index";
import { registerRenameGuard } from "../flow/linkGuardian/renameGuard";
import { registerFixCurrentFileCommand } from "../flow/linkGuardian/fixCurrentFileCommand";
import { registerHeadingRenameGuard } from "../flow/linkGuardian/headingRenameGuardListener";
import { computeLinkHealthCounts } from "../flow/linkGuardian/brokenLinksPanel";
import { foamIntegration } from "../flow/foamIntegration";
import { registerLanguageModelTools } from "../llm/languageModelTools";
import { PRODUCT } from "../../shared/productIdentity";
import { updateFlowStatus } from "../../services/flowStatusState";
import { logError, logInfo } from "../../core/logger";

export const flowCommandsActivator: FeatureActivator = {
  id: "flow-commands",
  activate: ({ extensionContext: context }) => {
    // Register Knowledge Graph commands (always, so "command not found" never occurs)
    FlowGraph.registerCommands(context);
  },
};

export const linkGuardiansActivator: FeatureActivator = {
  id: "link-guardians",
  activate: ({ extensionContext: context }) => {
    // Atomically fix markdown links on file/folder rename or move — always on,
    // independent of the KG feature flag (only needs the wikilink database).
    registerRenameGuard(context, (moves) =>
      FlowGraph.flowIndexService.submitMoves(moves),
    );

    // "Repair broken references in current file" — always on, same
    // feature-flag independence as the guards above.
    registerFixCurrentFileCommand(
      context,
      (workspacePath) => FlowGraph.getWikilinkDatabase(workspacePath),
      (workspacePath, uri) =>
        FlowGraph.flowIndexService.handleFileChanged(workspacePath, uri),
    );

    // Auto-fix other files' `#anchor` links when a heading is renamed on
    // save (through the shared pipeline apply matrix); report a removed
    // heading that still has backlinks.
    registerHeadingRenameGuard(
      context,
      (workspacePath) => FlowGraph.getWikilinkDatabase(workspacePath),
      (workspacePath, relPath, action) =>
        FlowGraph.flowIndexService.applyHeadingAction(
          workspacePath,
          relPath,
          action,
        ),
    );
  },
};

export const knowledgeGraphActivator: FeatureActivator = {
  id: "knowledge-graph",
  activate: ({ extensionContext: context }) => {
    // Initialize the indexer/knowledge graph database if either feature flag is enabled.
    // Both features share the same underlying database — enabling either one activates it.
    if (getExtensionConfig().indexerEnabled) {
      FlowGraph.initialize(context).catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        logError(
          "[Flow][Activation]",
          `FATAL: Failed to initialize indexer: ${msg}`,
          { toast: false },
        );
        logError(
          "[Flow][Activation]",
          `Error stack: ${err instanceof Error ? err.stack : "no stack"}`,
          { toast: false },
        );
      });
      // Register tools with VS Code LM API (GitHub Copilot, etc.)
      registerLanguageModelTools(context);
      // Full-text search toggled at runtime (spec 172 B1).
      let fullText = getExtensionConfig().indexerFullTextSearch;
      context.subscriptions.push(
        onConfigChange((cfg) => {
          if (cfg.indexerFullTextSearch === fullText) return;
          fullText = cfg.indexerFullTextSearch;
          FlowGraph.applyFullTextSearchSetting(fullText);
        }),
      );
    }
  },
};

export const wikilinksActivator: FeatureActivator = {
  id: "wikilinks",
  activate: ({ extensionContext: context }) => {
    // Broken-link counts feed the Graph status bar item (flow.status.graph,
    // features/flowStatusBar.ts), whose click opens Properties → Issues.
    function refreshBrokenLinksBar(): void {
      let count = 0;
      let ambiguous = 0;
      for (const folder of vscode.workspace.workspaceFolders ?? []) {
        const db = FlowGraph.getWikilinkDatabase(folder.uri.fsPath);
        if (!db) continue;
        const counts = computeLinkHealthCounts(db);
        count += counts.broken;
        ambiguous += counts.ambiguous;
      }
      updateFlowStatus("graph", {
        brokenLinks: count,
        ambiguousLinks: ambiguous,
      });
    }

    // `flow.fixBrokenLinks` ("Show all broken links") is
    // registered by the Link health activator (activation/linkHealth.ts).

    // Always initialize the wikilink indexer (not gated on KG flag)
    FlowGraph.initializeForWikilinks(context)
      .then(() => {
        // Wire change notifications so open webviews receive updated note lists
        foamIntegration.connect();
        refreshBrokenLinksBar();
        logInfo("[Flow][Activation]", `Note index ready`);
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        logError(
          "[Flow][Activation]",
          `Failed to initialize wikilink index: ${err}`,
          { toast: false },
        );
        vscode.window
          .showWarningMessage(
            `${PRODUCT.shortName}: Wikilink index failed to initialize — ${msg}. Wikilink suggestions will be unavailable.`,
            "Retry",
          )
          .then((action) => {
            if (action === "Retry") {
              FlowGraph.initializeForWikilinks(context)
                .then(() => {
                  foamIntegration.connect();
                  refreshBrokenLinksBar();
                })
                .catch((e) =>
                  logError("[Flow][Activation]", `Retry failed: ${e}`, {
                    toast: false,
                  }),
                );
            }
          });
      });

    // Refresh the broken-links count whenever the wikilink index updates
    context.subscriptions.push(
      foamIntegration.onDidChange(() => refreshBrokenLinksBar()),
    );
  },
};
