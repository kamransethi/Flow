/**
 * `.ofk` custom text editor (spec 168 US4): source + live preview + view
 * picker. The TextDocument is the source of truth, so VS Code owns dirty
 * state, Cmd/Ctrl+S, Revert, undo and hot exit. Webview edits are applied as
 * WorkspaceEdits; external changes are pushed in place (no reload). The panel
 * receives its messages directly (not through the MessageRouter) and answers
 * OFK_RENDER with the same engine as the note's ```ofk blocks.
 */
import * as path from "path";
import * as vscode from "vscode";
import { getExtensionConfig } from "../config/extensionConfig";
import { loadOfkEngine, type OfkEngine } from "../core/graph/ofkEngine";
import { postToWebview } from "../core/postToWebview";
import { logWarn } from "../core/logger";
import { attachFlowPanel, flowWebviewOptions } from "./flowPanel";
import { renderOfk } from "./handlers/ofkHandler";
import { flowBodyThemeAttr, flowHtmlAttrs } from "../shared/flowThemeHtml";
import { MessageType } from "../shared/messageTypes";
import type { OfkRenderResult } from "../shared/ofkTypes";
import { getNonce, webviewHtml } from "./webviewShell";

export const OFK_VIEW_TYPE = "flow.ofk";

interface PanelMessage {
  type?: string;
  text?: unknown;
  requestId?: unknown;
  source?: unknown;
  view?: unknown;
  theme?: unknown;
}

export function buildOfkFileEditorHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  text: string,
  theme: string,
  title: string,
  preset: unknown = "flow",
): string {
  const nonce = getNonce();
  const csp = webview.cspSource;
  return webviewHtml({
    webview,
    title,
    extensionUri,
    assets: ["webview.css", "ofk-file-editor.css", "ofk-file-editor.js"],
    init: { global: "FLOW_OFK_INIT", data: { text, fileName: title } },
    htmlAttrs: flowHtmlAttrs(theme, preset),
    bodyAttrs: flowBodyThemeAttr(theme, preset),
    nonce,
    csp: {
      styles: ["'unsafe-inline'"],
      scripts: [csp],
      fonts: ["data:"],
      images: ["data:", "blob:"],
    },
    body: `  <div id="root" class="ofk-file-editor"></div>`,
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

export class OfkFileEditorProvider implements vscode.CustomTextEditorProvider {
  private engine: OfkEngine | null = null;

  constructor(private readonly context: vscode.ExtensionContext) {}

  private getEngine(): OfkEngine {
    this.engine ??= loadOfkEngine(
      path.join(this.context.extensionUri.fsPath, "dist", "side-bundles"),
    );
    return this.engine;
  }

  private render(m: PanelMessage): Promise<OfkRenderResult> {
    return renderOfk(() => this.getEngine(), String(m.source ?? ""), {
      view: typeof m.view === "string" ? m.view : null,
      theme: m.theme === "dark" ? "dark" : "light",
    });
  }

  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken,
  ): Promise<void> {
    const webview = webviewPanel.webview;
    webview.options = flowWebviewOptions(this.context.extensionUri);
    webview.html = buildOfkFileEditorHtml(
      webview,
      this.context.extensionUri,
      document.getText(),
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
      void postToWebview(webview, MessageType.OFK_DOCUMENT_UPDATE, { text });
    });

    attachFlowPanel(webviewPanel, {
      document,
      onMessage: async (m) => {
        const message = m as PanelMessage;
        if (message?.type === MessageType.OFK_DOCUMENT_CHANGED) {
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
              "ofk",
              `Could not apply a change to ${document.uri.fsPath}`,
            );
          }
        } else if (message?.type === MessageType.OFK_RENDER) {
          const result = await this.render(message);
          void postToWebview(webview, MessageType.OFK_RENDERED, {
            requestId: String(message.requestId ?? ""),
            result,
          });
        }
      },
    });

    webviewPanel.onDidDispose(() => {
      docChange.dispose();
    });
  }
}

export function registerOfkFileEditor(
  context: vscode.ExtensionContext,
): vscode.Disposable {
  return vscode.window.registerCustomEditorProvider(
    OFK_VIEW_TYPE,
    new OfkFileEditorProvider(context),
    {
      webviewOptions: { retainContextWhenHidden: true },
      supportsMultipleEditorsPerDocument: false,
    },
  );
}
