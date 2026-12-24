import * as vscode from "vscode";
import { getActiveWebviewPanel } from "../../core/activeWebview";
import { MessageType } from "../../shared/messageTypes";
import { PRODUCT } from "../../shared/productIdentity";

/** Save-to-Git command (opens the commit dialog in the active editor). */
export function registerGitSyncCommand(context: vscode.ExtensionContext): void {
  // Save to Git — posts to the active webview to open the commit-message
  // dialog; OPEN_GIT_SYNC_DIALOG → TRIGGER_GIT_SYNC does the rest.
  context.subscriptions.push(
    vscode.commands.registerCommand("flow.git.saveAndSync", () => {
      const panel = getActiveWebviewPanel();
      if (panel) {
        panel.webview.postMessage({
          type: MessageType.OPEN_GIT_SYNC_DIALOG,
        });
      } else {
        vscode.window.showWarningMessage(
          `Open a markdown file in the ${PRODUCT.shortName} editor first.`,
        );
      }
    }),
  );
}
