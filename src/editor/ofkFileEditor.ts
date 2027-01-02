/**
 * `.ofk` custom text editor (spec 168 US4): the OpenFlowKit file viewer on the
 * same preview-first shell as the Mermaid/D2/Graphviz file editors. The
 * TextDocument is the source of truth, so VS Code owns dirty state, Cmd/Ctrl+S,
 * Revert, undo and hot exit. Webview edits are applied as WorkspaceEdits;
 * external changes are pushed in place (no reload). The panel receives its
 * messages directly (not through the MessageRouter) and answers OFK_RENDER
 * with the same engine as the note's ```ofk blocks.
 */
import * as path from "path";
import * as vscode from "vscode";
import { getExtensionConfig } from "../config/extensionConfig";
import { loadOfkEngine, type OfkEngine } from "../core/graph/ofkEngine";
import { postToWebview } from "../core/postToWebview";
import { flowWebviewOptions } from "./flowPanel";
import { renderOfk } from "./handlers/ofkHandler";
import type { FlowThemeMode } from "../shared/flowThemeHtml";
import { MessageType } from "../shared/messageTypes";
import type { OfkRenderResult } from "../shared/ofkTypes";
import { buildDiagramFileEditorHtml } from "./diagramFileEditorHtml";
import {
  attachDiagramFileDocumentSync,
  revisionOfText,
} from "./diagramFileDocumentSync";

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
  theme: FlowThemeMode,
  title: string,
  preset: unknown = "flow",
  revision?: string,
): string {
  return buildDiagramFileEditorHtml(webview, extensionUri, {
    title,
    theme,
    preset,
    assets: ["ofk-file-editor.css", "ofk-file-editor.js"],
    initGlobal: "FLOW_OFK_INIT",
    initData: { text, fileName: title, ...(revision ? { revision } : {}) },
    bodyClass: "cli-diagram-editor ofk-file-editor",
  });
}

function createOfkEngineGetter(
  context: vscode.ExtensionContext,
): () => OfkEngine {
  let engine: OfkEngine | null = null;
  return () => {
    engine ??= loadOfkEngine(
      path.join(context.extensionUri.fsPath, "dist", "side-bundles"),
    );
    return engine;
  };
}

/** Resolve a `.ofk` document in the shared preview-first shell. */
export async function resolveOfkFileEditor(
  context: vscode.ExtensionContext,
  document: vscode.TextDocument,
  webviewPanel: vscode.WebviewPanel,
): Promise<void> {
  const webview = webviewPanel.webview;
  webview.options = flowWebviewOptions(context.extensionUri);
  webview.html = buildOfkFileEditorHtml(
    webview,
    context.extensionUri,
    document.getText(),
    getExtensionConfig().theme,
    path.basename(document.uri.fsPath),
    getExtensionConfig().themePreset,
    revisionOfText(document.getText()),
  );
  const getEngine = createOfkEngineGetter(context);
  const render = (m: PanelMessage): Promise<OfkRenderResult> =>
    renderOfk(getEngine, String(m.source ?? ""), {
      view: typeof m.view === "string" ? m.view : null,
      theme: m.theme === "dark" ? "dark" : "light",
    });

  attachDiagramFileDocumentSync({
    panel: webviewPanel,
    document,
    changedType: MessageType.OFK_DOCUMENT_CHANGED,
    postUpdate: (text) => {
      void postToWebview(webview, MessageType.OFK_DOCUMENT_UPDATE, { text });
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
    logScope: "ofk",
    onMessage: async (message) => {
      if (message.type === MessageType.OFK_RENDER) {
        const result = await render(message);
        void postToWebview(webview, MessageType.OFK_RENDERED, {
          requestId: String(message.requestId ?? ""),
          result,
        });
      }
    },
  });
}

export class OfkFileEditorProvider implements vscode.CustomTextEditorProvider {
  constructor(private readonly context: vscode.ExtensionContext) {}

  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken,
  ): Promise<void> {
    await resolveOfkFileEditor(this.context, document, webviewPanel);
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
