/**
 * Shared PDF panel registry and tab opener. Lives apart from
 * `pdfCustomEditor.ts` so `linkNavigation.ts` can open PDFs without creating
 * an import cycle (spec 196).
 */
import * as vscode from "vscode";
import { postToWebview } from "../messageRouter";
import { MessageType } from "../../shared/messageTypes";

export const PDF_VIEW_TYPE = "flow.pdf";

export interface PendingSave {
  resolve(bytes: Uint8Array): void;
  reject(err: Error): void;
}

export interface LivePanel {
  panel: vscode.WebviewPanel;
  ready: boolean;
  pendingSaves: Map<string, PendingSave>;
}

export const livePanels = new Map<string, LivePanel>();
export const pendingFragments = new Map<string, string>();

/**
 * Open `uri` in a PDF tab beside the active editor, or focus (and re-aim) the
 * tab if it is already open. `fragment` is a `page=N`-style string without `#`.
 */
export async function openPdfInTab(
  uri: vscode.Uri,
  fragment = "",
): Promise<void> {
  const key = uri.toString();
  const live = livePanels.get(key);
  if (live) {
    if (fragment && live.ready) {
      void postToWebview(live.panel.webview, MessageType.PDF_PANEL_GOTO, {
        fragment,
      });
    } else if (fragment) {
      pendingFragments.set(key, fragment);
    }
    live.panel.reveal(live.panel.viewColumn, false);
    return;
  }
  if (fragment) pendingFragments.set(key, fragment);
  else pendingFragments.delete(key);
  await vscode.commands.executeCommand("vscode.openWith", uri, PDF_VIEW_TYPE, {
    viewColumn: vscode.ViewColumn.Beside,
  });
}
