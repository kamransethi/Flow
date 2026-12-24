/**
 * File custom editors for diagram formats opened from the Explorer:
 * - `.bpmn` (and future modelers): the descriptor-driven generic provider in
 *   `modelerPanel.ts` and `handlers/modelerHandler.ts`.
 * - `.excalidraw` (CustomEditorProvider, view type `flow.drawing`):
 *   the Drawing panel bundle on a `DrawingDocument` (see drawingDocument.ts),
 *   with VS Code dirty state, Save, Save As, Revert and backups (P-22).
 */
import * as vscode from "vscode";
import { getExtensionConfig } from "../config/extensionConfig";
import { MessageType } from "../shared/messageTypes";
import { postToWebview } from "../core/postToWebview";
import { attachFlowPanel, flowWebviewOptions } from "./flowPanel";
import {
  buildDrawingPanelHtml,
  drawingPanelTitle,
} from "./handlers/excalidrawHandler";
import { DrawingDocument } from "./drawingDocument";

export const DRAWING_VIEW_TYPE = "flow.drawing";

export class DrawingFileEditorProvider implements vscode.CustomEditorProvider<DrawingDocument> {
  private readonly changeEmitter = new vscode.EventEmitter<
    vscode.CustomDocumentContentChangeEvent<DrawingDocument>
  >();
  readonly onDidChangeCustomDocument = this.changeEmitter.event;

  constructor(private readonly context: vscode.ExtensionContext) {}

  async openCustomDocument(
    uri: vscode.Uri,
    openContext: vscode.CustomDocumentOpenContext,
    _token: vscode.CancellationToken,
  ): Promise<DrawingDocument> {
    const document = await DrawingDocument.open(uri, openContext.backupId);
    const sub = document.onDidChangeContent(() =>
      this.changeEmitter.fire({ document }),
    );
    document.onDidDispose(() => sub.dispose());
    return document;
  }

  async resolveCustomEditor(
    document: DrawingDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken,
  ): Promise<void> {
    const webview = webviewPanel.webview;
    webview.options = flowWebviewOptions(this.context.extensionUri);

    const title = drawingPanelTitle(document.uri.fsPath);
    webviewPanel.title = title;
    webview.html = buildDrawingPanelHtml(
      webview,
      this.context.extensionUri,
      {
        snapshot: document.snapshot,
        requestId: document.uri.toString(),
        theme: getExtensionConfig().theme,
        mode: "file",
      },
      title,
      getExtensionConfig().themePreset,
    );

    attachFlowPanel(webviewPanel, {
      document,
      onMessage: (msg) => {
        if (msg?.type === MessageType.DRAWING_DOCUMENT_CHANGED) {
          if (typeof msg.snapshot === "string") {
            document.applyEdit(msg.snapshot);
          }
        }
      },
    });
    const replaced = document.onDidReplace((snapshot) => {
      void postToWebview(webview, MessageType.DRAWING_DOCUMENT_UPDATE, {
        snapshot,
      });
    });
    webviewPanel.onDidDispose(() => {
      replaced.dispose();
    });
  }

  saveCustomDocument(
    document: DrawingDocument,
    cancellation: vscode.CancellationToken,
  ): Thenable<void> {
    return document.save(cancellation);
  }

  saveCustomDocumentAs(
    document: DrawingDocument,
    destination: vscode.Uri,
    cancellation: vscode.CancellationToken,
  ): Thenable<void> {
    return document.saveAs(destination, cancellation);
  }

  revertCustomDocument(
    document: DrawingDocument,
    cancellation: vscode.CancellationToken,
  ): Thenable<void> {
    return document.revert(cancellation);
  }

  backupCustomDocument(
    document: DrawingDocument,
    context: vscode.CustomDocumentBackupContext,
    cancellation: vscode.CancellationToken,
  ): Thenable<vscode.CustomDocumentBackup> {
    return document.backup(context.destination, cancellation);
  }
}

export function registerDiagramCustomEditors(
  context: vscode.ExtensionContext,
): vscode.Disposable[] {
  return [
    vscode.window.registerCustomEditorProvider(
      DRAWING_VIEW_TYPE,
      new DrawingFileEditorProvider(context),
      {
        webviewOptions: { retainContextWhenHidden: true },
        supportsMultipleEditorsPerDocument: false,
      },
    ),
  ];
}
