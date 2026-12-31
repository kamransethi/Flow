/**
 * Descriptor-driven modeler host registration (spec 196): one generic text
 * editor provider and one block-panel opener parameterized by the `modeler`
 * descriptor in `src/shared/diagramFormats.json`.
 */
import * as path from "path";
import * as vscode from "vscode";
import { DIAGRAM_FORMATS } from "../shared/diagramRegistry.generated";
import type {
  DiagramFormatId,
  GeneratedModelerConfig,
} from "../shared/diagramRegistry.generated";
import { MessageType } from "../shared/messageTypes";
import { postToWebview } from "../core/postToWebview";
import { getExtensionConfig } from "../config/extensionConfig";
import { flowBodyThemeAttr, flowHtmlAttrs } from "../shared/flowThemeHtml";
import { panelSaveCancelHandler } from "./panelDispatcher";
import {
  openFlowPanel,
  attachFlowPanel,
  flowWebviewOptions,
} from "./flowPanel";
import { logWarn } from "../core/logger";
import { getNonce, webviewHtml } from "./webviewShell";
import type { HandlerContext, RoutedMessage } from "./messageRouter";

type RegistryFormat = (typeof DIAGRAM_FORMATS)[number];

export type ModelerFormat = Extract<
  RegistryFormat,
  { modeler: GeneratedModelerConfig }
>;

function hasModeler(format: RegistryFormat): format is ModelerFormat {
  return "modeler" in format && format.modeler !== undefined;
}

export const MODELER_FORMATS: readonly ModelerFormat[] =
  DIAGRAM_FORMATS.filter(hasModeler);

export function modelerFormat(id: string): ModelerFormat | undefined {
  return MODELER_FORMATS.find((format) => format.id === id);
}

export function modelerPanelTitle(
  format: ModelerFormat,
  fsPath: string,
): string {
  return `${format.modeler.titleLabel} \u2014 ${path.basename(fsPath)}`;
}

export interface ModelerPanelHtmlInit {
  content: string;
  requestId: string;
  theme: string;
  /** "file": custom editor (VS Code save); "block": opened from a note. */
  mode: "file" | "block";
}

function modelerCssAsset(format: ModelerFormat): string {
  return format.modeler.bundle.replace(/\.js$/, ".css");
}

/** The bundle URI the main webview loads for off-screen preview rendering. */
export function modelerBundleUri(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  format: ModelerFormat,
): vscode.Uri {
  return webview.asWebviewUri(
    vscode.Uri.joinPath(extensionUri, "dist", format.modeler.bundle),
  );
}

/** Webview HTML for a modeler panel, shared by note panels and file editors. */
export function buildModelerPanelHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  format: ModelerFormat,
  init: ModelerPanelHtmlInit,
  title: string,
  preset: unknown = "flow",
): string {
  const nonce = getNonce();
  const cspSource = webview.cspSource;
  return webviewHtml({
    webview,
    title,
    extensionUri,
    assets: ["webview.css", modelerCssAsset(format), format.modeler.bundle],
    init: { global: format.modeler.initGlobal, data: init },
    htmlAttrs: flowHtmlAttrs(init.theme, preset),
    bodyAttrs: flowBodyThemeAttr(init.theme, preset),
    nonce,
    csp: {
      styles: ["'unsafe-inline'"],
      scripts: [cspSource, "'wasm-unsafe-eval'"],
      workers: ["blob:"],
      fonts: ["data:"],
      images: ["data:", "blob:"],
      connect: [],
    },
    body: `  <div id="root"></div>`,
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

export function openModelerBlockPanel(
  format: ModelerFormat,
  message: RoutedMessage<typeof MessageType.MODELER_OPEN>,
  ctx: HandlerContext,
  context: vscode.ExtensionContext,
): void {
  const { theme, themePreset } = getExtensionConfig();
  const title = modelerPanelTitle(format, ctx.document.uri.fsPath);
  const panel = openFlowPanel(
    format.modeler.panelViewType,
    title,
    // Beside keeps the note webview alive to receive MODELER_SAVED.
    vscode.ViewColumn.Beside,
    context.extensionUri,
    {
      document: ctx.document,
      onMessage: panelSaveCancelHandler<{
        type: string;
        format?: string;
        content?: string;
        svg?: string;
        requestId?: string;
      }>({
        saveType: MessageType.MODELER_PANEL_SAVE,
        cancelType: MessageType.MODELER_PANEL_CANCEL,
        onSave: (msg) => {
          if (msg.format !== format.id) return;
          postToWebview(ctx.webview, MessageType.MODELER_SAVED, {
            format: format.id as DiagramFormatId,
            requestId: msg.requestId ?? message.requestId,
            content: msg.content ?? "",
            svg: msg.svg ?? "",
          });
          panel.dispose();
        },
        onCancel: () => panel.dispose(),
      }),
    },
  );
  panel.webview.html = buildModelerPanelHtml(
    panel.webview,
    context.extensionUri,
    format,
    {
      content: message.content ?? "",
      requestId: message.requestId,
      theme,
      mode: "block",
    },
    title,
    themePreset,
  );
}

export class ModelerTextEditorProvider
  implements vscode.CustomTextEditorProvider
{
  constructor(
    private readonly context: vscode.ExtensionContext,
    readonly format: ModelerFormat,
  ) {}

  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken,
  ): Promise<void> {
    const webview = webviewPanel.webview;
    webview.options = flowWebviewOptions(this.context.extensionUri);

    const title = modelerPanelTitle(this.format, document.uri.fsPath);
    webview.html = buildModelerPanelHtml(
      webview,
      this.context.extensionUri,
      this.format,
      {
        content: document.getText(),
        requestId: document.uri.toString(),
        theme: getExtensionConfig().theme,
        mode: "file",
      },
      title,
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
      void postToWebview(webview, MessageType.MODELER_DOCUMENT_UPDATE, {
        format: this.format.id as DiagramFormatId,
        content: text,
      });
    });

    attachFlowPanel(webviewPanel, {
      document,
      onMessage: async (msg) => {
        if (msg?.type === MessageType.MODELER_DOCUMENT_CHANGED) {
          if (msg.format !== this.format.id) return;
          if (typeof msg.content !== "string") return;
          if (msg.content === document.getText()) return;
          lastApplied = msg.content;
          const ok = await replaceDocumentText(document, msg.content);
          if (!ok) {
            lastApplied = null;
            logWarn(
              this.format.modeler.engine,
              `Could not apply a diagram change to ${document.uri.fsPath}`,
            );
          }
        }
      },
    });

    webviewPanel.onDidDispose(() => {
      docChange.dispose();
    });
  }
}

export function registerModelerTextEditor(
  context: vscode.ExtensionContext,
  format: ModelerFormat,
): vscode.Disposable {
  return vscode.window.registerCustomEditorProvider(
    format.modeler.viewType,
    new ModelerTextEditorProvider(context, format),
    {
      webviewOptions: { retainContextWhenHidden: true },
      supportsMultipleEditorsPerDocument: false,
    },
  );
}
