/** Opens and wires the Flow Sheets panel (spec 231). */
import * as path from "path";
import * as vscode from "vscode";
import { getExtensionConfig } from "../config/extensionConfig";
import type { GraphDatabase } from "../core/graph/database";
import { resolveNoteInsideWorkspace } from "../core/graph/writeTools";
import { indexMarkdownFileForWikilinks } from "../features/flow/flowIndexer";
import { notifyWikilinkChange } from "../features/flow/flowState";
import { showWarningWithActions } from "../features/notifications";
import { openFlowPanel } from "./flowPanel";
import {
  createSheetPanelController,
  type SheetPanelController,
} from "./handlers/sheetHandler";
import { buildSheetPanelHtml } from "./xlsx/sheetPanelHtml";

let currentSheetPanel: vscode.WebviewPanel | undefined;

export function openSheetPanel(
  context: vscode.ExtensionContext,
  getDb: () => GraphDatabase | null,
  getWorkspacePath: () => string | null,
): void {
  if (currentSheetPanel) {
    currentSheetPanel.reveal();
    return;
  }
  const workspacePath =
    getWorkspacePath() ??
    vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ??
    null;
  if (!workspacePath) {
    void showWarningWithActions(
      "Open a workspace folder first to view Flow Sheets.",
    );
    return;
  }
  const config = getExtensionConfig();
  const controllerHolder: { current?: SheetPanelController } = {};
  const panel = openFlowPanel(
    "flowSheets",
    "Flow Sheets",
    vscode.ViewColumn.Active,
    context.extensionUri,
    {
      localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, "dist")],
      onMessage: (message) => controllerHolder.current?.handleMessage(message),
    },
  );
  const controller = createSheetPanelController({
    webview: panel.webview,
    workspacePath,
    getDb,
    getIdentity: () => getExtensionConfig().sheetIdentity,
    openNote: async (relPath) => {
      const abs = resolveNoteInsideWorkspace(workspacePath, relPath, "path");
      await vscode.commands.executeCommand(
        "vscode.open",
        vscode.Uri.file(abs),
        { preview: false },
      );
    },
    refreshNotes: async (relPaths) => {
      const db = getDb();
      if (!db) return;
      for (const relPath of relPaths) {
        await indexMarkdownFileForWikilinks(
          db,
          workspacePath,
          path.join(workspacePath, relPath),
          true,
        );
      }
      db.resolveLinks();
      db.scheduleSave();
      notifyWikilinkChange();
    },
  });
  controllerHolder.current = controller;
  panel.webview.html = buildSheetPanelHtml(
    panel.webview,
    context.extensionUri,
    {
      title: "Flow Sheets",
      theme: config.theme,
      fontCode: config.fontCode,
    },
    config.themePreset,
  );
  currentSheetPanel = panel;
  panel.onDidDispose(() => {
    currentSheetPanel = undefined;
  });
}
