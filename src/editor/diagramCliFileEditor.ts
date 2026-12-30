/**
 * Preview-first custom text editor for diagram files (.mmd, .d2, .dot,
 * .gv). The TextDocument stays the source of truth (dirty state, save, revert,
 * undo, hot exit); the webview opens on the rendered preview with an editable
 * source pane one click away.
 */

import * as path from "path";
import * as vscode from "vscode";
import { postToWebview } from "../core/postToWebview";
import { flowWebviewOptions } from "./flowPanel";
import { getExtensionConfig } from "../config/extensionConfig";
import { attachDiagramFileDocumentSync } from "./diagramFileDocumentSync";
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

export interface DiagramFileEditorHtmlOptions {
  title: string;
  theme: FlowThemeMode;
  preset?: unknown;
  /** Dist assets after webview.css. */
  assets: string[];
  initGlobal: string;
  initData: unknown;
  bodyClass: string;
}

/** Shared HTML shell for the preview-first diagram file editors. */
export function buildDiagramFileEditorHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  options: DiagramFileEditorHtmlOptions,
): string {
  const nonce = getNonce();
  const csp = webview.cspSource;
  return webviewHtml({
    webview,
    title: options.title,
    extensionUri,
    assets: ["webview.css", ...options.assets],
    init: { global: options.initGlobal, data: options.initData },
    htmlAttrs: flowHtmlAttrs(options.theme, options.preset ?? "flow"),
    bodyAttrs: flowBodyThemeAttr(options.theme, options.preset ?? "flow"),
    nonce,
    csp: {
      styles: ["'unsafe-inline'"],
      scripts: [csp],
      fonts: ["data:"],
      images: ["data:", "blob:"],
    },
    body: `  <div id="root" class="${options.bodyClass}"></div>`,
  });
}

export function buildCliDiagramFileEditorHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  init: CliDiagramEditorInit,
  theme: FlowThemeMode,
  title: string,
  preset: unknown = "flow",
): string {
  return buildDiagramFileEditorHtml(webview, extensionUri, {
    title,
    theme,
    preset,
    assets: [
      "cli-diagram-panel.css",
      // Mermaid renders in the webview from the bundled runtime (spec 253);
      // CLI diagrams render on the host and never load it.
      ...(init.formatId === "mermaid" ? ["mermaid.min.js"] : []),
      "cli-diagram-panel.js",
    ],
    initGlobal: "FLOW_CLI_DIAGRAM_INIT",
    initData: init,
    bodyClass: "cli-diagram-editor",
  });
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

    attachDiagramFileDocumentSync({
      panel: webviewPanel,
      document,
      changedType: MessageType.CLI_DIAGRAM_DOCUMENT_CHANGED,
      postUpdate: (text) => {
        void postToWebview(webview, MessageType.CLI_DIAGRAM_DOCUMENT_UPDATE, {
          text,
        });
      },
      logScope: "cli-diagram",
      onMessage: async (m) => {
        if (m.type === MessageType.CLI_DIAGRAM_RENDER) {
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
