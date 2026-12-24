import * as fs from "fs";
import * as vscode from "vscode";
import { getExtensionConfig, SECTION } from "../../config/extensionConfig";
import type { FeatureActivator } from "../../core/featureActivator";
import { logError } from "../../core/logger";
import { setSemanticIndexAccess } from "../../editor/settingsPanelState";
import {
  createDefaultSemanticIndexService,
  setSemanticIndexService,
  type SemanticIndexService,
} from "../../services/semanticIndex";
import { wikilinkDatabases } from "../flow/flowState";
import { confirmModal } from "../notifications";

const SCOPE = "semanticIndex";

function folders(): string[] {
  return (vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath);
}

function run(label: string, task: Promise<void>): void {
  task.catch((err: unknown) =>
    logError(
      SCOPE,
      `${label} failed: ${err instanceof Error ? err.message : String(err)}`,
    ),
  );
}

async function openFolder(service: SemanticIndexService): Promise<void> {
  const dir = service.revealFolder();
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  await vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(dir));
}

async function deleteIndex(service: SemanticIndexService): Promise<void> {
  const ok = await confirmModal(
    "Delete the semantic index for every open folder? Agents lose semantic search until it is rebuilt.",
    "Delete index",
  );
  if (ok) await service.deleteIndex();
}

const HOME_REFRESH_MS = 1000;

/**
 * Semantic index (spec 165 part B): starts and stops the service live from
 * `indexer.semantic.enabled` and registers its commands.
 */
export const semanticIndexActivator: FeatureActivator = {
  id: "semantic-index",
  activate: ({ extensionContext, subscribe }) => {
    const service = createDefaultSemanticIndexService({
      extensionPath: extensionContext.extensionPath,
      getFolders: folders,
      getDatabase: (ws) => wikilinkDatabases.get(ws),
    });
    setSemanticIndexService(service);
    setSemanticIndexAccess({
      getStatus: () => service.getStatus(),
      onDidChange: (listener) => service.onDidChange(listener),
      rebuild: () => service.rebuild(),
      deleteIndex: () => service.deleteIndex(),
      openFolder: () => openFolder(service),
    });

    // Home's Index rows show the semantic status (spec 165); refresh at most
    // once a second while it changes.
    let lastHomeRefresh = 0;
    let homeTimer: ReturnType<typeof setTimeout> | undefined;
    const refreshHome = () => {
      if (homeTimer) return;
      const wait = Math.max(0, lastHomeRefresh + HOME_REFRESH_MS - Date.now());
      homeTimer = setTimeout(() => {
        homeTimer = undefined;
        lastHomeRefresh = Date.now();
        void vscode.commands.executeCommand("flow.home.refresh");
      }, wait);
    };
    const offStatus = service.onDidChange(refreshHome);

    const sync = () => {
      if (getExtensionConfig().indexerSemanticEnabled) {
        run("Start", service.start());
      } else {
        run("Stop", service.stop());
      }
    };
    sync();

    subscribe(
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration(`${SECTION}.indexer.semantic.enabled`)) {
          sync();
        }
      }),
      vscode.commands.registerCommand("flow.semantic.rebuild", () =>
        service.rebuild(),
      ),
      vscode.commands.registerCommand("flow.semantic.deleteIndex", () =>
        deleteIndex(service),
      ),
      vscode.commands.registerCommand("flow.semantic.openFolder", () =>
        openFolder(service),
      ),
      {
        dispose: () => {
          offStatus();
          if (homeTimer) clearTimeout(homeTimer);
          setSemanticIndexAccess(undefined);
          setSemanticIndexService(undefined);
          run("Stop", service.stop());
        },
      },
    );
  },
};
