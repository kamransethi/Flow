/**
 * Shared TextDocument sync for the preview-first diagram file editors
 * (`.mmd`/`.d2`/`.dot`/`.gv` and `.ofk`): the TextDocument is the source of
 * truth, webview edits apply as WorkspaceEdits, our own change echo is
 * skipped, and external changes push into the webview without a reload.
 */
import * as vscode from "vscode";
import { logWarn } from "../core/logger";
import { attachFlowPanel, type FlowPanelMessage } from "./flowPanel";

export interface DiagramFileDocumentSyncOptions {
  panel: vscode.WebviewPanel;
  document: vscode.TextDocument;
  /** Webview→host message type carrying an edited source text. */
  changedType: string;
  /** Push the current document text to the webview (typed poster). */
  postUpdate: (text: string) => void;
  /** Handle any other host message (render requests, docs, etc.). */
  onMessage: (message: FlowPanelMessage) => void | Promise<void>;
  logScope: string;
}

function replaceDocumentText(
  document: vscode.TextDocument,
  text: string,
): Thenable<boolean> {
  const edit = new vscode.WorkspaceEdit();
  edit.replace(
    document.uri,
    new vscode.Range(0, 0, document.lineCount, 0),
    text,
  );
  return vscode.workspace.applyEdit(edit);
}

export function attachDiagramFileDocumentSync(
  options: DiagramFileDocumentSyncOptions,
): void {
  const { panel, document } = options;
  let lastApplied: string | null = null;

  const docChange = vscode.workspace.onDidChangeTextDocument((e) => {
    if (e.document.uri.toString() !== document.uri.toString()) return;
    if (e.contentChanges.length === 0) return; // dirty-flag only
    const text = e.document.getText();
    if (text === lastApplied) return;
    lastApplied = null;
    options.postUpdate(text);
  });

  attachFlowPanel(panel, {
    document,
    onMessage: async (message) => {
      if (!message || typeof message.type !== "string") return;
      if (message.type === options.changedType) {
        if (
          typeof message.text !== "string" ||
          message.text === document.getText()
        )
          return;
        lastApplied = message.text;
        const ok = await replaceDocumentText(document, message.text);
        if (!ok) {
          lastApplied = null;
          logWarn(
            options.logScope,
            `Could not apply a change to ${document.uri.fsPath}`,
          );
        }
        return;
      }
      await options.onMessage(message);
    },
  });

  panel.onDidDispose(() => {
    docChange.dispose();
  });
}
