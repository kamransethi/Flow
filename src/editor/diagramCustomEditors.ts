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
import { logWarn } from "../core/logger";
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
  private readonly webviews = new Map<string, vscode.Webview>();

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

    const key = document.uri.toString();
    this.webviews.set(key, webview);
    attachFlowPanel(webviewPanel, {
      document,
      onMessage: (msg) => {
        if (msg?.type === MessageType.DRAWING_DOCUMENT_CHANGED) {
          if (typeof msg.snapshot === "string") {
            document.applyEdit(msg.snapshot);
          }
        } else if (msg?.type === MessageType.DRAWING_DOCUMENT_SAVE) {
          void document.save().then(
            () => {
              void postToWebview(webview, MessageType.DRAWING_DOCUMENT_SAVED, {
                ok: true,
              });
            },
            (error) => {
              const reason =
                error instanceof Error ? error.message : String(error);
              logWarn(
                "drawing",
                `Could not save ${document.uri.fsPath}: ${reason}`,
              );
              void postToWebview(webview, MessageType.DRAWING_DOCUMENT_SAVED, {
                ok: false,
                error: `The drawing could not be saved: ${reason}`,
              });
            },
          );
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
      this.webviews.delete(key);
    });
  }

  saveCustomDocument(
    document: DrawingDocument,
    cancellation: vscode.CancellationToken,
  ): Thenable<void> {
    const webview = this.webviews.get(document.uri.toString());
    return document.save(cancellation).then(
      () => {
        if (webview) {
          void postToWebview(webview, MessageType.DRAWING_DOCUMENT_SAVED, {
            ok: true,
          });
        }
      },
      (error: unknown) => {
        const reason = error instanceof Error ? error.message : String(error);
        if (webview) {
          void postToWebview(webview, MessageType.DRAWING_DOCUMENT_SAVED, {
            ok: false,
            error: `The drawing could not be saved: ${reason}`,
          });
        }
        throw error;
      },
    );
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
