/**
 * Author: Flux Software
 *
 * UI and export handlers for the markdown editor.
 * Extracted from MarkdownEditorProvider for modularity.
 */

import * as vscode from "vscode";
import * as path from "path";
import { MessageType } from "../../shared/messageTypes";
import { toErrorMessage } from "../../shared/errorUtils";
import { type HandlerContext, type MessageRouter } from "../messageRouter";
import { resolveMediaTargetFolder } from "../utils/pathUtils";
import { SETTINGS_REGISTRY_KEYS } from "../../config/settingsRegistryKeys";
import { writeSettingAndAck } from "./settings/settingWriteAckHandler";
import { OPEN_FEATURE_TOUR_COMMAND } from "../../features/featureTour";

/** Register all UI/export message handlers with the router. */
export function registerUiHandlers(router: MessageRouter): void {
  router.register(
    MessageType.OPEN_ATTACHMENTS_FOLDER,
    handleOpenAttachmentsFolder,
  );
  router.register(MessageType.EXPORT_DOCUMENT, handleExportDocument);
  router.register(MessageType.EXPORT_TABLE_CSV, handleExportTableCsv);
  router.register(MessageType.EDIT_MERMAID_SOURCE, handleEditMermaidSource);
  router.register(MessageType.UPDATE_SETTING, handleUpdateSetting);
  router.register(MessageType.OPEN_COMMAND_PALETTE, handleOpenCommandPalette);
  router.register(MessageType.OPEN_GRAPH_VIEW, handleOpenGraphView);
  router.register(MessageType.OPEN_FEATURE_TOUR, handleOpenFeatureTour);
}

/**
 * Handle opening the attachments folder from the toolbar
 */
export async function handleOpenAttachmentsFolder(
  _message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const { document } = ctx;
  const mediaFolderName = ctx.getConfig<string>("mediaPath", "media");

  // Resolve absolute path using same logic as saving images
  const targetDir = resolveMediaTargetFolder(
    document,
    mediaFolderName,
    ctx.getConfig,
  );
  if (!targetDir) {
    vscode.window.showErrorMessage(
      "Cannot determine attachments folder location.",
    );
    return;
  }

  try {
    // Create folder if it doesn't exist yet
    const dirUri = vscode.Uri.file(targetDir);
    try {
      await vscode.workspace.fs.stat(dirUri);
    } catch {
      // Folder doesn't exist, create it so we can open it
      await vscode.workspace.fs.createDirectory(dirUri);
    }

    // Reveal in OS completely
    await vscode.commands.executeCommand("revealFileInOS", dirUri);
  } catch (error) {
    const errorMessage = toErrorMessage(error);
    vscode.window.showErrorMessage(
      `Failed to open attachments folder: ${errorMessage}`,
    );
  }
}

/**
 * Handle document export request from webview
 */
export async function handleExportDocument(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const { document } = ctx;
  const format = message.format as string;

  // ── PDF / DOCX path — walker-based payload ───────────────────────
  const { exportDocumentFromPayload } =
    await import("../../features/documentExport");
  const payload = {
    format: format as "pdf" | "docx",
    doc: (message.doc as Record<string, unknown>) ?? {},
    assets:
      (message.assets as Array<{
        nodeId: string;
        format: string;
        pngDataUrl: string;
      }>) ?? [],
    localImages:
      (message.localImages as Array<{
        relativeSrc: string;
        absolutePath: string;
      }>) ?? [],
    title: (message.title as string) ?? "",
    frontmatter: (message.frontmatter as Record<string, unknown>) ?? {},
    sourceFilePath: (message.sourceFilePath as string) ?? "",
  };
  await exportDocumentFromPayload(payload, document);
}

export async function handleExportTableCsv(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const { document } = ctx;
  const csv = typeof message.csv === "string" ? message.csv : "";
  if (!csv.trim()) {
    vscode.window.showErrorMessage("No table data available to export as CSV.");
    return;
  }

  const documentDir = vscode.Uri.joinPath(document.uri, "..");
  const defaultName = `${path.parse(document.uri.fsPath).name}-table.csv`;
  const targetUri = await vscode.window.showSaveDialog({
    defaultUri: vscode.Uri.joinPath(documentDir, defaultName),
    filters: {
      CSV: ["csv"],
    },
    saveLabel: "Export Table as CSV",
  });

  if (!targetUri) {
    return;
  }

  try {
    await vscode.workspace.fs.writeFile(targetUri, Buffer.from(csv, "utf8"));
    const openLabel = "Open";
    const choice = await vscode.window.showInformationMessage(
      `Table exported to ${path.basename(targetUri.fsPath)}`,
      openLabel,
    );
    if (choice === openLabel) {
      await vscode.commands.executeCommand("vscode.open", targetUri);
    }
  } catch (error) {
    const errorMessage = toErrorMessage(error);
    vscode.window.showErrorMessage(`Failed to export CSV: ${errorMessage}`);
  }
}

/**
 * Open the same document in VS Code's default text editor beside the
 * WYSIWYG view, scrolled to the `` ```mermaid `` fence that contains the
 * given code.  Hides the outline pane while the source view is open and
 * restores it when the tab is closed.
 */
export async function handleEditMermaidSource(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const code = ((message.code as string) || "").trim();

  // Find the line of the ```mermaid fence whose body matches the code
  const lines = ctx.document.getText().split("\n");
  let targetLine = 0;
  let found = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^```mermaid\s*$/i.test(lines[i].trim())) {
      // Collect the fence body to match against the requested code
      let body = "";
      for (let j = i + 1; j < lines.length; j++) {
        if (lines[j].trim().startsWith("```")) break;
        if (body) body += "\n";
        body += lines[j];
      }
      if (body.trim() === code) {
        targetLine = i;
        break;
      }
      // If code is empty or no exact match yet, use first fence
      if (!found) targetLine = i;
      found = true;
    }
  }
  await revealSourceLine(ctx, targetLine);
}

/**
 * Open the note itself in the default text editor beside the WYSIWYG view at
 * `targetLine`. Hides the outline pane until that editor closes. Shared by
 * Mermaid and OFK "Open in text editor" (spec 170).
 */
export async function revealSourceLine(
  ctx: HandlerContext,
  targetLine: number,
): Promise<void> {
  const { document, webview } = ctx;

  // Hide outline pane
  webview.postMessage({
    type: MessageType.SET_OUTLINE_VISIBLE,
    visible: false,
  });

  // Open source view scrolled to the fence
  const position = new vscode.Position(targetLine, 0);
  const selection = new vscode.Range(position, position);

  await vscode.commands.executeCommand(
    "vscode.openWith",
    document.uri,
    "default",
    {
      viewColumn: vscode.ViewColumn.Beside,
      selection,
    },
  );

  // Restore outline when the source editor beside is no longer visible
  const editorWatcher = vscode.window.onDidChangeVisibleTextEditors(
    (editors) => {
      const stillOpen = editors.some(
        (e) =>
          e.document.uri.toString() === document.uri.toString() &&
          e.viewColumn !== vscode.ViewColumn.Active,
      );
      if (!stillOpen) {
        webview.postMessage({
          type: MessageType.SET_OUTLINE_VISIBLE,
          visible: true,
        });
        editorWatcher.dispose();
      }
    },
  );
}

/**
 * Handle setting update request from webview
 */
export async function handleUpdateSetting(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  await writeSettingAndAck(
    message.key,
    message.value,
    SETTINGS_REGISTRY_KEYS,
    (m) => ctx.webview.postMessage(m),
  );
}

/**
 * Handle request to open Graph View interface.
 */
export async function handleOpenCommandPalette(
  _message: { type: string; [key: string]: unknown },
  _ctx: HandlerContext,
): Promise<void> {
  await vscode.commands.executeCommand("workbench.action.showCommands");
}

export async function handleOpenGraphView(
  _message: { type: string; [key: string]: unknown },
  _ctx: HandlerContext,
): Promise<void> {
  await vscode.commands.executeCommand("flow.knowledgeGraph.openGraph");
}

/** The ⋯ menu's "Open feature tour" item runs the tour command. */
export async function handleOpenFeatureTour(
  _message: { type: string; [key: string]: unknown },
  _ctx: HandlerContext,
): Promise<void> {
  await vscode.commands.executeCommand(OPEN_FEATURE_TOUR_COMMAND);
}

// HostPlugin manifest — delegates to the existing register function above.
import type { HostPlugin } from "../hostPlugin";
export const plugin: HostPlugin = {
  register(router) {
    registerUiHandlers(router);
  },
};
