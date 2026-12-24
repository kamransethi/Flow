import * as vscode from "vscode";
import {
  getActiveWebviewPanel,
  getSelectedText,
  getActiveDocumentUri,
} from "../core/activeWebview";
import { MessageType } from "../shared/messageTypes";
import { openSettingsPanel } from "../editor/SettingsPanel";
import { normalizeSettingsTarget } from "../shared/settingsPages";
import * as FlowGraph from "./flow/index";
import { PRODUCT } from "../shared/productIdentity";
import { registerEditorPaletteCommands } from "./editorPaletteCommands";
import { registerPresentationCommand } from "./presentationCommand";
import { registerUnwrapParagraphsCommand } from "./unwrapParagraphsCommand";
import { registerHtmlOutlineCommand } from "./htmlOutlineCommand";

/** Commands that open, navigate and query the active Flow editor. */
export function registerEditorCommands(context: vscode.ExtensionContext): void {
  registerEditorPaletteCommands(context);
  registerPresentationCommand(context);
  registerUnwrapParagraphsCommand(context);
  registerHtmlOutlineCommand(context);

  context.subscriptions.push(
    vscode.commands.registerCommand(
      "flow.openFile",
      async (uri?: vscode.Uri) => {
        let targetUri = uri;

        const activeEditor = vscode.window.activeTextEditor;

        // If no URI passed (e.g. run from command palette), prefer the active markdown editor
        if (
          !targetUri &&
          activeEditor &&
          activeEditor.document.languageId === "markdown"
        ) {
          const document = activeEditor.document;

          // Support both file and untitled schemes
          if (
            document.uri.scheme === "file" ||
            document.uri.scheme === "untitled"
          ) {
            targetUri = document.uri;
          }
        }

        // If we still don't have a URI, ask user to pick a file
        if (!targetUri) {
          const uris = await vscode.window.showOpenDialog({
            canSelectMany: false,
            filters: {
              Markdown: ["md", "markdown"],
            },
          });
          if (uris && uris[0]) {
            targetUri = uris[0];
          }
        }

        if (targetUri) {
          await vscode.commands.executeCommand(
            "vscode.openWith",
            targetUri,
            "flow.editor",
          );
        }
      },
    ),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(
      "flow.openInTextEditor",
      async (uri?: vscode.Uri) => {
        const targetUri = uri ?? vscode.window.activeTextEditor?.document.uri;
        if (targetUri) {
          await vscode.commands.executeCommand(
            "vscode.openWith",
            targetUri,
            "default",
          );
        }
      },
    ),
  );

  // Register TOC outline toggle command (Option 2 - TOC Overlay)
  context.subscriptions.push(
    vscode.commands.registerCommand("flow.toggleTocOutlineView", () => {
      const panel = getActiveWebviewPanel();
      if (panel) {
        panel.webview.postMessage({
          type: MessageType.TOGGLE_TOC_OUTLINE_VIEW,
        });
      }
    }),
  );

  // Navigate to heading from outline tree
  context.subscriptions.push(
    vscode.commands.registerCommand("flow.navigateToHeading", (pos: number) => {
      const panel = getActiveWebviewPanel();
      if (panel) {
        panel.webview.postMessage({
          type: MessageType.NAVIGATE_TO_HEADING,
          pos,
        });
      }
    }),
  );

  // Expose selected text so Copilot and other extensions can query our editor's selection
  context.subscriptions.push(
    vscode.commands.registerCommand("flow.getSelectedText", () => {
      return getSelectedText();
    }),
  );

  // Expose the active document URI so Copilot and other extensions can discover the file
  context.subscriptions.push(
    vscode.commands.registerCommand("flow.getActiveDocumentUri", () => {
      return getActiveDocumentUri()?.toString();
    }),
  );

  // Open Attachments Folder — forwards to the active webview which resolves the
  // per-document media path and opens it in the OS file manager.
  context.subscriptions.push(
    vscode.commands.registerCommand("flow.openAttachmentsFolder", () => {
      const panel = getActiveWebviewPanel();
      if (panel) {
        panel.webview.postMessage({
          type: MessageType.OPEN_ATTACHMENTS_FOLDER,
        });
      } else {
        vscode.window.showWarningMessage(
          `Open a markdown file in the ${PRODUCT.shortName} editor first.`,
        );
      }
    }),
  );

  // Open custom settings panel
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "flow.openSettingsPanel",
      // Optional argument: { page?, anchor? } (or just a page id).
      (target?: unknown) => {
        const indexerCbs = FlowGraph.getIndexerCallbacks();
        const graphCbs = FlowGraph.getGraphCallbacks();
        openSettingsPanel(context, {
          ...normalizeSettingsTarget(target),
          ...(indexerCbs ? { indexer: indexerCbs } : {}),
          ...(graphCbs ? { graph: graphCbs } : {}),
        });
      },
    ),
  );
}
