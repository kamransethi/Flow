/**
 * Custom editor for spreadsheet files opened directly from the Explorer.
 *
 * Covers both formats IronCalc can round-trip: .xlsx (binary, read/written
 * as ic bytes through xlsxHost.ts), .csv and .tsv (plain text).
 *
 * A CustomEditorProvider (spec 196): the webview reports edits
 * (SPREADSHEET_DOCUMENT_CHANGED), so VS Code owns dirty state, Save
 * (Cmd/Ctrl+S), Revert, close prompts and hot-exit backups through
 * SpreadsheetDocument.
 */

import * as path from "path";
import * as vscode from "vscode";
import { MessageType } from "../../shared/messageTypes";
import { getExtensionConfig } from "../../config/extensionConfig";
import { flashSuccess } from "../../features/notifications";
import { attachFlowPanel, flowWebviewOptions } from "../flowPanel";
import {
  buildSpreadsheetErrorHtml,
  buildSpreadsheetPanelHtml,
} from "./spreadsheetPanelHtml";
import { SpreadsheetDocument } from "./spreadsheetDocument";

export const SPREADSHEET_FILE_VIEW_TYPE = "flow.spreadsheet";

function buildPanelHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  document: SpreadsheetDocument,
): string {
  const config = getExtensionConfig();
  if (document.loadError) {
    return buildSpreadsheetErrorHtml(
      webview,
      extensionUri,
      document.loadError,
      config.theme,
      config.fontCode,
      config.themePreset,
    );
  }
  return buildSpreadsheetPanelHtml(
    webview,
    extensionUri,
    {
      csv: document.csv,
      meta: null,
      format: document.format,
      icBase64: document.icBase64,
      requestId: document.uri.toString(),
      standalone: true,
      title: `Spreadsheet — ${path.basename(document.uri.fsPath)}`,
    },
    config.theme,
    config.fontCode,
    config.themePreset,
  );
}

class SpreadsheetFileEditorProvider implements vscode.CustomEditorProvider<SpreadsheetDocument> {
  private readonly changes = new vscode.EventEmitter<
    vscode.CustomDocumentContentChangeEvent<SpreadsheetDocument>
  >();
  readonly onDidChangeCustomDocument = this.changes.event;

  constructor(private readonly context: vscode.ExtensionContext) {}

  async openCustomDocument(
    uri: vscode.Uri,
    openContext: vscode.CustomDocumentOpenContext,
  ): Promise<SpreadsheetDocument> {
    const document = await SpreadsheetDocument.open(uri, openContext);
    document.onDidChangeContent(() => this.changes.fire({ document }));
    return document;
  }

  async resolveCustomEditor(
    document: SpreadsheetDocument,
    panel: vscode.WebviewPanel,
    _token: vscode.CancellationToken,
  ): Promise<void> {
    const webview = panel.webview;
    webview.options = flowWebviewOptions(this.context.extensionUri);
    const render = () => {
      webview.html = buildPanelHtml(
        webview,
        this.context.extensionUri,
        document,
      );
    };
    render();
    const replaced = document.onDidReplace(() => render());
    attachFlowPanel(panel, {
      document,
      onMessage: async (msg) => {
        if (
          msg.type === MessageType.SPREADSHEET_DOCUMENT_CHANGED ||
          msg.type === MessageType.SPREADSHEET_PANEL_SAVE
        ) {
          document.applyEdit({
            csv: msg.csv,
            icBase64: msg.icBase64,
          });
          if (msg.type === MessageType.SPREADSHEET_PANEL_SAVE) {
            await vscode.commands.executeCommand("workbench.action.files.save");
          }
        } else if (msg.type === MessageType.SPREADSHEET_PANEL_RETRY) {
          await document.reloadFromDisk();
        }
      },
    });
    panel.onDidDispose(() => replaced.dispose());
  }

  async saveCustomDocument(
    document: SpreadsheetDocument,
    _cancellation: vscode.CancellationToken,
  ): Promise<void> {
    await document.save();
    flashSuccess("Spreadsheet saved");
  }

  saveCustomDocumentAs(
    document: SpreadsheetDocument,
    destination: vscode.Uri,
    cancellation: vscode.CancellationToken,
  ): Thenable<void> {
    return document.saveAs(destination, cancellation);
  }

  revertCustomDocument(
    document: SpreadsheetDocument,
    cancellation: vscode.CancellationToken,
  ): Thenable<void> {
    return document.revert(cancellation);
  }

  backupCustomDocument(
    document: SpreadsheetDocument,
    context: vscode.CustomDocumentBackupContext,
    cancellation: vscode.CancellationToken,
  ): Thenable<vscode.CustomDocumentBackup> {
    return document.backup(context.destination, cancellation);
  }

  dispose(): void {
    this.changes.dispose();
  }
}

export function registerSpreadsheetFileEditor(
  context: vscode.ExtensionContext,
): vscode.Disposable {
  return vscode.window.registerCustomEditorProvider(
    SPREADSHEET_FILE_VIEW_TYPE,
    new SpreadsheetFileEditorProvider(context),
    {
      webviewOptions: { retainContextWhenHidden: true },
      supportsMultipleEditorsPerDocument: false,
    },
  );
}
