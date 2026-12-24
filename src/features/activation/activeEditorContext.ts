import * as vscode from "vscode";
import type { FeatureActivator } from "../../core/featureActivator";
import { setActiveDocumentUri } from "../../core/activeWebview";

export const activeEditorContextActivator: FeatureActivator = {
  id: "active-editor-context",
  activate: ({ subscribe }) => {
    // Clear active context when switching to another editor type
    subscribe(
      vscode.window.onDidChangeActiveTextEditor((editor) => {
        if (
          editor?.document.uri.scheme === "file" &&
          editor.document.languageId === "markdown"
        ) {
          setActiveDocumentUri(editor.document.uri);
        }

        // Custom editors appear as undefined in activeTextEditor, so if we get a text editor here, disable context
        if (editor && editor.document.languageId !== "markdown") {
          // If a regular text editor is active, clear our active context
          // Note: markdown languageId for default text editor; webview handled via view state events
          vscode.commands.executeCommand("setContext", "flow.isActive", false);
        }
      }),
    );
  },
};
