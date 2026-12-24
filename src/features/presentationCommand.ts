import * as vscode from "vscode";
import { getActiveWebviewPanel } from "../core/activeWebview";
import { postToWebview } from "../editor/messageRouter";
import { MessageType } from "../shared/messageTypes";
import { PRODUCT } from "../shared/productIdentity";

/** Command Palette / editor-title / keybinding id (spec 125, package.json by WP-A1). */
export const START_PRESENTATION_COMMAND = "flow.startPresentation";

/**
 * "Start presentation": asks the active Flow editor webview to enter
 * presentation mode. The webview runs the same code as the toolbar's
 * `view.present` action (features/presentation.ts).
 */
export function registerPresentationCommand(
  context: vscode.ExtensionContext,
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand(START_PRESENTATION_COMMAND, () => {
      const panel = getActiveWebviewPanel();
      if (!panel) {
        void vscode.window.showWarningMessage(
          `Open a markdown file in the ${PRODUCT.shortName} editor first.`,
        );
        return;
      }
      void postToWebview(panel.webview, MessageType.START_PRESENTATION, {});
    }),
  );
}
