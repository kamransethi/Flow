/**
 * Read-only custom editor for Office Open XML documents (.docx / .pptx),
 * rendered by `@silurus/ooxml` in a sandboxed webview (spec 180).
 *
 * Same shape as the PDF viewer (ADR 0014): the host reads the file and posts
 * a plain `Uint8Array` over `postMessage`, so one code path covers files
 * inside and outside the workspace and the webview never needs filesystem
 * access. There is no edit/save contract — the library is read-only and the
 * file bytes never change.
 */

import * as path from "path";
import * as vscode from "vscode";
import { getExtensionConfig } from "../../config/extensionConfig";
import { logError, logInfo } from "../../core/logger";
import { confirmModal } from "../../features/notifications";
import { MessageType } from "../../shared/messageTypes";
import type { OfficeFileType } from "../../shared/payloads/officePayloads";
import { toPlainBytes } from "../binaryBytes";
import { attachFlowPanel, flowWebviewOptions } from "../flowPanel";
import { postToWebview } from "../messageRouter";
import { buildOfficePanelHtml } from "./officePanelHtml";

export const OFFICE_VIEW_TYPE = "flow.office";

const LOG_SCOPE = "[Flow][Office]";

/** Above this size the user is asked before the file is loaded into memory. */
export const LARGE_OFFICE_BYTES = 150 * 1024 * 1024;

/** Office format for a file path, or null when the viewer does not handle it. */
export function officeFileTypeForPath(filePath: string): OfficeFileType | null {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".docx") return "docx";
  if (ext === ".pptx") return "pptx";
  return null;
}

class OfficeDocument implements vscode.CustomDocument {
  constructor(readonly uri: vscode.Uri) {}
  dispose(): void {
    /* state lives in the webview */
  }
}

class OfficeEditorProvider implements vscode.CustomReadonlyEditorProvider<OfficeDocument> {
  constructor(private readonly context: vscode.ExtensionContext) {}

  openCustomDocument(uri: vscode.Uri): OfficeDocument {
    return new OfficeDocument(uri);
  }

  resolveCustomEditor(
    document: OfficeDocument,
    panel: vscode.WebviewPanel,
  ): void {
    const webview = panel.webview;
    webview.options = flowWebviewOptions(this.context.extensionUri);

    const title = vscode.workspace.asRelativePath(document.uri);
    webview.html = buildOfficePanelHtml(
      webview,
      this.context.extensionUri,
      title,
      getExtensionConfig().theme,
      getExtensionConfig().themePreset,
    );

    attachFlowPanel(panel, {
      document,
      onMessage: async (msg) => {
        if (msg.type === MessageType.OFFICE_PANEL_READY) {
          await this.sendDocument(document, webview);
        }
      },
    });
  }

  private async sendDocument(
    document: OfficeDocument,
    webview: vscode.Webview,
  ): Promise<void> {
    const uri = document.uri;
    const fileName = path.basename(uri.fsPath);
    const fileType = officeFileTypeForPath(uri.fsPath);
    const fail = (error: string) =>
      postToWebview(webview, MessageType.OFFICE_PANEL_LOAD, {
        fileName,
        fileType: fileType ?? ("docx" satisfies OfficeFileType),
        error,
      });

    if (!fileType) {
      await fail("Flow can only view .docx and .pptx files.");
      return;
    }
    try {
      const stat = await vscode.workspace.fs.stat(uri);
      if (stat.size > LARGE_OFFICE_BYTES) {
        const mb = Math.round(stat.size / (1024 * 1024));
        const openAnyway = await confirmModal(
          `This Office document is ${mb} MB. Opening it may use a lot of memory.`,
          "Open anyway",
        );
        if (!openAnyway) {
          await fail("Opening was cancelled because the file is large.");
          return;
        }
      }
      const bytes = await vscode.workspace.fs.readFile(uri);
      logInfo(LOG_SCOPE, `Loaded ${uri.fsPath} (${bytes.byteLength} bytes)`);
      await postToWebview(webview, MessageType.OFFICE_PANEL_LOAD, {
        bytes: toPlainBytes(bytes),
        fileName,
        fileType,
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      logError(LOG_SCOPE, `Could not read ${uri.fsPath}: ${reason}`, {
        toast: false,
      });
      await fail(`This document could not be opened: ${reason}`);
    }
  }
}

export function registerOfficeEditor(
  context: vscode.ExtensionContext,
): vscode.Disposable {
  return vscode.window.registerCustomEditorProvider(
    OFFICE_VIEW_TYPE,
    new OfficeEditorProvider(context),
    {
      webviewOptions: { retainContextWhenHidden: false },
      supportsMultipleEditorsPerDocument: false,
    },
  );
}
