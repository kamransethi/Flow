/**
 * Preview-first custom text editor for diagram files (.mmd, .d2, .dot,
 * .gv). The TextDocument stays the source of truth (dirty state, save, revert,
 * undo, hot exit); the webview opens on the rendered preview with an editable
 * source pane one click away.
 */

import * as path from "path";
import * as vscode from "vscode";
import { logWarn } from "../core/logger";
import { postToWebview } from "../core/postToWebview";
import { attachFlowPanel, flowWebviewOptions } from "./flowPanel";
import { getExtensionConfig } from "../config/extensionConfig";
import {
  flowBodyThemeAttr,
  flowHtmlAttrs,
  type FlowThemeMode,
} from "../shared/flowThemeHtml";
import { MessageType } from "../shared/messageTypes";
import { diagramFileEditorFormatForFilePath } from "../shared/diagramFormats";
import { getNonce, webviewHtml } from "./webviewShell";
import { openCliDiagramDocs, replyCliDiagramRender } from "./cliDiagramHost";

export const CLI_DIAGRAM_VIEW_TYPE = "flow.cliDiagram";

export interface CliDiagramEditorInit {
  formatId: string;
  label: string;
  fileName: string;
  text: string;
}

export function buildCliDiagramFileEditorHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  init: CliDiagramEditorInit,
  theme: FlowThemeMode,
  title: string,
  preset: unknown = "flow",
): string {
  const nonce = getNonce();
  const csp = webview.cspSource;
  return webviewHtml({
    webview,
    title,
    extensionUri,
    assets: [
      "webview.css",
      "cli-diagram-panel.css",
      // Mermaid renders in the webview from the bundled runtime (spec 253);
      // CLI diagrams render on the host and never load it.
      ...(init.formatId === "mermaid" ? ["mermaid.min.js"] : []),
      "cli-diagram-panel.js",
    ],
    init: { global: "FLOW_CLI_DIAGRAM_INIT", data: init },
    htmlAttrs: flowHtmlAttrs(theme, preset),
    bodyAttrs: flowBodyThemeAttr(theme, preset),
    nonce,
    csp: {
      styles: ["'unsafe-inline'"],
      scripts: [csp],
      fonts: ["data:"],
      images: ["data:", "blob:"],
    },
    body: `  <div id="root" class="cli-diagram-editor"></div>`,
  });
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

export class DiagramCliFileEditorProvider
  implements vscode.CustomTextEditorProvider
{
  constructor(private readonly context: vscode.ExtensionContext) {}

  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken,
  ): Promise<void> {
    const webview = webviewPanel.webview;
    webview.options = flowWebviewOptions(this.context.extensionUri);
    const format = diagramFileEditorFormatForFilePath(document.uri.fsPath);
    const formatId = format?.id ?? "";
    const label = format?.label ?? "Diagram";
    webview.html = buildCliDiagramFileEditorHtml(
      webview,
      this.context.extensionUri,
      {
        formatId,
        label,
        fileName: path.basename(document.uri.fsPath),
        text: document.getText(),
      },
      getExtensionConfig().theme,
      path.basename(document.uri.fsPath),
      getExtensionConfig().themePreset,
    );

    // The text this editor wrote last, to skip our own change echo.
    let lastApplied: string | null = null;

    const docChange = vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.document.uri.toString() !== document.uri.toString()) return;
      if (e.contentChanges.length === 0) return; // dirty-flag only
      const text = e.document.getText();
      if (text === lastApplied) return;
      lastApplied = null;
      void postToWebview(webview, MessageType.CLI_DIAGRAM_DOCUMENT_UPDATE, {
        text,
      });
    });

    attachFlowPanel(webviewPanel, {
      document,
      onMessage: async (m) => {
        if (!m || typeof m.type !== "string") return;
        if (m.type === MessageType.CLI_DIAGRAM_DOCUMENT_CHANGED) {
          if (typeof m.text !== "string" || m.text === document.getText())
            return;
          lastApplied = m.text;
          const ok = await replaceDocumentText(document, m.text);
          if (!ok) {
            lastApplied = null;
            logWarn(
              "cli-diagram",
              `Could not apply a diagram change to ${document.uri.fsPath}`,
            );
          }
        } else if (m.type === MessageType.CLI_DIAGRAM_RENDER) {
          await replyCliDiagramRender(
            webview,
            formatId,
            typeof m.source === "string" ? m.source : "",
            typeof m.requestId === "string" ? m.requestId : "",
            m.recheck === true,
          );
        } else if (m.type === MessageType.CLI_DIAGRAM_OPEN_DOCS) {
          await openCliDiagramDocs(formatId);
        }
      },
    });

    webviewPanel.onDidDispose(() => {
      docChange.dispose();
    });
  }
}

export function registerDiagramCliFileEditor(
  context: vscode.ExtensionContext,
): vscode.Disposable {
  return vscode.window.registerCustomEditorProvider(
    CLI_DIAGRAM_VIEW_TYPE,
    new DiagramCliFileEditorProvider(context),
    {
      webviewOptions: { retainContextWhenHidden: true },
      supportsMultipleEditorsPerDocument: false,
    },
  );
}
