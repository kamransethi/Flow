/**
 * Generic preview-first custom text editor for text diagram files
 * (`.mmd`, `.ofk`, `.d2`, `.dot`, `.gv`). The TextDocument stays the source
 * of truth (dirty state, save, revert, undo, hot exit); the webview opens on
 * the rendered preview with an editable source pane one click away.
 *
 * Registered as `flow.diagram`; legacy view types `flow.cliDiagram` and
 * `flow.ofk` stay registered as aliases so restored tabs keep working.
 */

import * as path from "path";
import * as vscode from "vscode";
import { postToWebview } from "../core/postToWebview";
import { flowWebviewOptions } from "./flowPanel";
import { getExtensionConfig } from "../config/extensionConfig";
import {
  attachDiagramFileDocumentSync,
  revisionOfText,
} from "./diagramFileDocumentSync";
import type { FlowThemeMode } from "../shared/flowThemeHtml";
import { MessageType } from "../shared/messageTypes";
import { diagramFileEditorFormatForFilePath } from "../shared/diagramFormats";
import { buildDiagramFileEditorHtml } from "./diagramFileEditorHtml";
import { openCliDiagramDocs, replyCliDiagramRender } from "./cliDiagramHost";
import { OFK_VIEW_TYPE, resolveOfkFileEditor } from "./ofkFileEditor";

export const DIAGRAM_VIEW_TYPE = "flow.diagram";
export const CLI_DIAGRAM_VIEW_TYPE = "flow.cliDiagram";
export const LEGACY_DIAGRAM_VIEW_TYPES = [
  CLI_DIAGRAM_VIEW_TYPE,
  OFK_VIEW_TYPE,
] as const;

export interface CliDiagramEditorInit {
  formatId: string;
  label: string;
  fileName: string;
  text: string;
  revision?: string;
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
    const format = diagramFileEditorFormatForFilePath(document.uri.fsPath);
    if (format?.engine.adapter === "ofk") {
      await resolveOfkFileEditor(this.context, document, webviewPanel);
      return;
    }
    const webview = webviewPanel.webview;
    webview.options = flowWebviewOptions(this.context.extensionUri);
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
        revision: revisionOfText(document.getText()),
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
      postDocumentUpdate: (text, revision) => {
        void postToWebview(webview, MessageType.TEXT_DIAGRAM_DOCUMENT_UPDATE, {
          text,
          ...(revision ? { revision } : {}),
        });
      },
      postSaved: (result) => {
        void postToWebview(webview, MessageType.TEXT_DIAGRAM_SAVED, result);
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
  const provider = new DiagramCliFileEditorProvider(context);
  const options = {
    webviewOptions: { retainContextWhenHidden: true },
    supportsMultipleEditorsPerDocument: false,
  };
  const registrations = [
    vscode.window.registerCustomEditorProvider(
      DIAGRAM_VIEW_TYPE,
      provider,
      options,
    ),
    ...LEGACY_DIAGRAM_VIEW_TYPES.map((viewType) =>
      vscode.window.registerCustomEditorProvider(viewType, provider, options),
    ),
  ];
  return {
    dispose: () => {
      for (const registration of registrations) registration.dispose();
    },
  };
}
