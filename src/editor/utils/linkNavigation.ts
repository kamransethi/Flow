/**
 * Shared external URL and workspace file-link navigation for editor panels.
 * Used by the Markdown editor handlers and the BPMN panel/custom editor.
 */
import * as vscode from "vscode";
import * as path from "path";
import { MessageType } from "../../shared/messageTypes";
import { toErrorMessage } from "../../shared/errorUtils";
import { logError, logInfo, logWarn } from "../../core/logger";
import { showError, showWarningWithActions } from "../../core/notifications";
import { postToWebview } from "../../core/postToWebview";
import {
  getReadyWebview,
  setPendingScrollAnchor,
} from "../../core/activeWebview";
import { openPdfInTab } from "../pdf/pdfPanels";
import { graphEditorViewTypeFor } from "../../core/graph/graphFileTypes";
import { diagramOpenPlanForPath } from "../diagramOpenRouter";
import {
  extractLinkFragment,
  resolveLocalUriWithStat,
  type LinkDocument,
} from "./pathUtils";

const fail = (m: string) => logError("[Flow][Files]", m, { toast: false });
const info = (m: string) => logInfo("[Flow][Files]", m);

const EXTERNAL_LINK_SCHEMES = ["http://", "https://", "mailto:"];

/** Scheme check shared by every external-link surface (case-insensitive). */
export function isAllowedExternalLinkUrl(
  url: string,
  allowedSchemes: readonly string[] = EXTERNAL_LINK_SCHEMES,
): boolean {
  const lower = url.toLowerCase();
  return allowedSchemes.some((scheme) => lower.startsWith(scheme));
}

/** Open a validated external URL (http, https, mailto). */
export async function openExternalLinkUrl(url: string): Promise<void> {
  try {
    info(`handleOpenExternalLink called with URL: ${url}`);

    if (!url) {
      logWarn("[Flow][Files]", `No URL provided for external link`);
      return;
    }

    if (!isAllowedExternalLinkUrl(url)) {
      logWarn("[Flow][Files]", `Invalid external URL format: ${url}`);
      return;
    }

    info(`Opening external link: ${url}`);
    await vscode.env.openExternal(vscode.Uri.parse(url));
    info(`Successfully opened external link`);
  } catch (error) {
    const errorMessage = toErrorMessage(error);
    fail(`Failed to open external link: ${errorMessage} ${error}`);
    void showError(error, "Failed to open link");
  }
}

/** Open a document-relative or workspace-relative file link in VS Code. */
export async function openFileLinkTarget(
  filePath: string,
  document: LinkDocument,
  options: { openToSide?: boolean } = {},
): Promise<void> {
  try {
    if (!filePath) {
      logWarn("[Flow][Files]", `No path provided for file link`);
      return;
    }

    const resolved = await resolveLocalUriWithStat(filePath, document);
    if (!resolved) {
      void showWarningWithActions(`File not found: ${filePath}`);
      return;
    }
    const { uri: fileUri, stat } = resolved;

    if (stat.type === vscode.FileType.Directory) {
      await vscode.commands.executeCommand("revealInExplorer", fileUri);
      vscode.window.setStatusBarMessage(
        `$(folder) Folder revealed: ${path.basename(fileUri.fsPath)}`,
        2000,
      );
      return;
    }

    const diagramPlan = diagramOpenPlanForPath(fileUri.fsPath);
    if (diagramPlan) {
      if (diagramPlan.target === "external" || diagramPlan.externalApp) {
        await vscode.commands.executeCommand("vscode.open", fileUri);
      } else if (diagramPlan.viewType) {
        await vscode.commands.executeCommand(
          "vscode.openWith",
          fileUri,
          diagramPlan.viewType,
          { viewColumn: vscode.ViewColumn.Active, preview: false },
        );
      }
      return;
    }

    const ext = path.extname(fileUri.fsPath).toLowerCase();
    const imageExtensions = [
      ".png",
      ".jpg",
      ".jpeg",
      ".gif",
      ".svg",
      ".webp",
      ".bmp",
      ".ico",
      ".tiff",
      ".tif",
    ];

    if (imageExtensions.includes(ext)) {
      await vscode.commands.executeCommand("vscode.open", fileUri);
    } else if (ext === ".pdf") {
      await openPdfInTab(fileUri, extractLinkFragment(filePath));
    } else if (ext === ".md") {
      // Preserve any `#section` anchor so we can scroll to it after opening.
      const anchor = extractLinkFragment(filePath);
      if (options.openToSide) {
        await vscode.commands.executeCommand(
          "vscode.openWith",
          fileUri,
          "flow.editor",
          vscode.ViewColumn.Beside,
        );
      } else {
        await vscode.commands.executeCommand(
          "vscode.openWith",
          fileUri,
          "flow.editor",
        );
      }
      if (anchor) {
        const readyWebview = getReadyWebview(fileUri);
        if (readyWebview) {
          void postToWebview(readyWebview, MessageType.SCROLL_TO_ANCHOR, {
            slug: anchor,
          });
        } else {
          setPendingScrollAnchor(fileUri, anchor);
        }
      }
    } else {
      const viewType = graphEditorViewTypeFor(fileUri.fsPath);
      if (viewType) {
        await vscode.commands.executeCommand(
          "vscode.openWith",
          fileUri,
          viewType,
          { viewColumn: vscode.ViewColumn.Active, preview: false },
        );
        return;
      }
      try {
        const doc = await vscode.workspace.openTextDocument(fileUri);
        await vscode.window.showTextDocument(doc);
      } catch (error) {
        const errorMessage = toErrorMessage(error);
        if (
          errorMessage.includes("Binary") ||
          errorMessage.includes("binary")
        ) {
          await vscode.commands.executeCommand("vscode.open", fileUri);
        } else {
          throw error;
        }
      }
    }
  } catch (error) {
    void showError(error, "Failed to open file");
  }
}
