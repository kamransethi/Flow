/**
 * Custom editor for `.pdf` files (default editor for the extension).
 *
 * Renders with pdf.js in a sandboxed webview: scripting off, no remote
 * origins (see pdfPanelHtml.ts). The host reads the file and sends the raw
 * bytes over `postMessage`, so one code path covers PDFs inside and outside
 * the workspace, and the webview never needs filesystem access.
 *
 * `#page=N` handling: VS Code does not reliably hand a URI fragment to a
 * custom editor, so the requested fragment is kept host-side
 * (`pendingFragments` for a tab that is still booting, a live
 * `PDF_PANEL_GOTO` for one that is already open) and delivered with the bytes.
 *
 * Editing: the webview owns the edits (pdf.js annotation storage). It reports
 * "dirty" as a content change, and on save/backup the host asks it for the
 * finished bytes (`PDF_PANEL_SAVE_REQUEST` → `PDF_PANEL_SAVE_RESULT`). Undo
 * stays inside the webview, so VS Code's edit stack is not used.
 * Signed, encrypted and read-only files are saved to a copy instead
 * (pdfSavePolicy.ts).
 */

import * as path from "path";
import * as vscode from "vscode";
import {
  getExtensionConfig,
  onConfigChange,
} from "../../config/extensionConfig";
import { logError, logInfo, logWarn } from "../../core/logger";
import { confirmModal } from "../../features/notifications";
import { MessageType } from "../../shared/messageTypes";
import { isAllowedPdfExternalUrl } from "../../shared/pdfLink";
import { attachFlowPanel, flowWebviewOptions } from "../flowPanel";
import { postToWebview } from "../messageRouter";
import { toPlainBytes } from "../binaryBytes";
import { buildPdfPanelHtml } from "./pdfPanelHtml";
import {
  livePanels,
  openPdfInTab,
  pendingFragments,
  PDF_VIEW_TYPE,
  type LivePanel,
} from "./pdfPanels";
import { pathStyleFor } from "../../core/graph/pathStyle";
import {
  type PdfFacts,
  type PdfProtection,
  defaultCopyName,
  getPdfProtection,
  isPermissionError,
  protectionMessage,
} from "./pdfSavePolicy";

export { PDF_VIEW_TYPE, openPdfInTab };

const LOG_SCOPE = "[Flow][PDF]";

/** Above this size the user is asked before the file is loaded into memory. */
export const LARGE_PDF_BYTES = 150 * 1024 * 1024;

/** How long to wait for the webview to hand back the edited bytes. */
export const SAVE_TIMEOUT_MS = 120_000;

export { toPlainBytes };

/** Bytes from the webview may arrive as a typed array, an ArrayBuffer or a plain object. */
function fromWebviewBytes(value: unknown): Uint8Array | null {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  return null;
}

class PdfDocument implements vscode.CustomDocument {
  facts: PdfFacts = { encrypted: false, signed: false };
  constructor(
    readonly uri: vscode.Uri,
    /** Hot-exit backup to load instead of the file, once. */
    public backupUri?: vscode.Uri,
  ) {}
  dispose(): void {
    /* state lives in the webview */
  }
}

let saveCounter = 0;

/** Ask before handing a link from inside a PDF to the system. */
export async function confirmAndOpenPdfLink(url: string): Promise<void> {
  if (!isAllowedPdfExternalUrl(url)) {
    logWarn(
      LOG_SCOPE,
      `Blocked link with disallowed scheme: ${url.slice(0, 80)}`,
    );
    return;
  }
  const confirmed = await confirmModal(
    `This PDF wants to open an external link.\n${url}`,
    "Open",
  );
  if (!confirmed) return;
  await vscode.env.openExternal(vscode.Uri.parse(url));
}

class PdfEditorProvider implements vscode.CustomEditorProvider<PdfDocument> {
  private readonly changes = new vscode.EventEmitter<
    vscode.CustomDocumentContentChangeEvent<PdfDocument>
  >();
  readonly onDidChangeCustomDocument = this.changes.event;

  constructor(private readonly context: vscode.ExtensionContext) {}

  dispose(): void {
    this.changes.dispose();
  }

  openCustomDocument(
    uri: vscode.Uri,
    openContext: vscode.CustomDocumentOpenContext,
  ): PdfDocument {
    return new PdfDocument(
      uri,
      openContext.backupId ? vscode.Uri.parse(openContext.backupId) : undefined,
    );
  }

  resolveCustomEditor(document: PdfDocument, panel: vscode.WebviewPanel): void {
    const key = document.uri.toString();
    const webview = panel.webview;
    webview.options = flowWebviewOptions(this.context.extensionUri);

    const entry: LivePanel = { panel, ready: false, pendingSaves: new Map() };
    livePanels.set(key, entry);

    const title = vscode.workspace.asRelativePath(document.uri);
    webview.html = buildPdfPanelHtml(
      webview,
      this.context.extensionUri,
      title,
      getExtensionConfig().theme,
      getExtensionConfig().themePreset,
    );

    attachFlowPanel(panel, {
      document,
      onMessage: async (msg) => {
        switch (msg.type) {
          case MessageType.PDF_PANEL_READY:
            entry.ready = true;
            await this.sendDocument(document, webview);
            break;
          case MessageType.PDF_PANEL_OPEN_LINK:
            if (typeof msg.url === "string") {
              await confirmAndOpenPdfLink(msg.url);
            }
            break;
          case MessageType.PDF_PANEL_DIRTY:
            this.changes.fire({ document });
            break;
          case MessageType.PDF_PANEL_DOC_INFO:
            document.facts = {
              encrypted: msg.encrypted === true,
              signed: msg.signed === true,
            };
            break;
          case MessageType.PDF_PANEL_SAVE_RESULT:
            this.settleSave(entry, msg as Record<string, unknown>);
            break;
        }
      },
    });

    panel.onDidDispose(() => {
      for (const pending of entry.pendingSaves.values()) {
        pending.reject(new Error("The PDF tab was closed before saving."));
      }
      entry.pendingSaves.clear();
      if (livePanels.get(key) === entry) livePanels.delete(key);
      pendingFragments.delete(key);
    });
  }

  // ── Save, save as, revert, backup ─────────────────────────────────────

  async saveCustomDocument(
    document: PdfDocument,
    token: vscode.CancellationToken,
  ): Promise<void> {
    const reason = await getPdfProtection(document.uri, document.facts);
    if (reason) {
      await this.saveACopy(document, reason, token);
      return;
    }
    const bytes = await this.requestBytes(document, token);
    try {
      await vscode.workspace.fs.writeFile(document.uri, bytes);
      logInfo(LOG_SCOPE, `Saved ${document.uri.fsPath}`);
    } catch (err) {
      if (!isPermissionError(err)) throw err;
      await this.saveACopy(document, "readonly", token, bytes);
    }
  }

  async saveCustomDocumentAs(
    document: PdfDocument,
    destination: vscode.Uri,
    token: vscode.CancellationToken,
  ): Promise<void> {
    const bytes = await this.requestBytes(document, token);
    await vscode.workspace.fs.writeFile(destination, bytes);
    logInfo(LOG_SCOPE, `Saved ${document.uri.fsPath} as ${destination.fsPath}`);
  }

  async revertCustomDocument(document: PdfDocument): Promise<void> {
    const live = livePanels.get(document.uri.toString());
    document.backupUri = undefined;
    if (live?.ready)
      await this.sendDocument(document, live.panel.webview, true);
  }

  async backupCustomDocument(
    document: PdfDocument,
    context: vscode.CustomDocumentBackupContext,
    token: vscode.CancellationToken,
  ): Promise<vscode.CustomDocumentBackup> {
    const bytes = await this.requestBytes(document, token);
    await vscode.workspace.fs.writeFile(context.destination, bytes);
    return {
      id: context.destination.toString(),
      delete: () =>
        void Promise.resolve(
          vscode.workspace.fs.delete(context.destination),
        ).catch(() => undefined),
    };
  }

  /**
   * Write the edits to a new file the user picks. The original stays as it
   * is, so its tab is reloaded from disk and the copy opens in its place.
   */
  private async saveACopy(
    document: PdfDocument,
    reason: PdfProtection,
    token: vscode.CancellationToken,
    bytes?: Uint8Array,
  ): Promise<void> {
    const { message, detail } = protectionMessage(reason);
    const saveCopy = "Save a Copy…";
    const choice = await vscode.window.showWarningMessage(
      message,
      { modal: true, detail },
      saveCopy,
    );
    if (choice !== saveCopy) throw new vscode.CancellationError();

    const original = document.uri;
    const originalPath = pathStyleFor(original.fsPath);
    const defaultUri = vscode.Uri.file(
      originalPath.join(
        originalPath.dirname(original.fsPath),
        defaultCopyName(originalPath.basename(original.fsPath)),
      ),
    );
    const destination = await vscode.window.showSaveDialog({
      defaultUri,
      filters: { PDF: ["pdf"] },
      saveLabel: "Save Copy",
      title: "Save a copy with your highlights and notes",
    });
    if (!destination) throw new vscode.CancellationError();
    if (destination.toString() === original.toString()) {
      void vscode.window.showErrorMessage(
        "Choose a different file name. The original PDF can't be changed.",
      );
      throw new vscode.CancellationError();
    }

    const data = bytes ?? (await this.requestBytes(document, token));
    await vscode.workspace.fs.writeFile(destination, data);
    logInfo(
      LOG_SCOPE,
      `Saved a copy of ${original.fsPath} as ${destination.fsPath}`,
    );

    const live = livePanels.get(original.toString());
    if (live?.ready)
      await this.sendDocument(document, live.panel.webview, true);
    await vscode.commands.executeCommand(
      "vscode.openWith",
      destination,
      PDF_VIEW_TYPE,
      { viewColumn: live?.panel.viewColumn ?? vscode.ViewColumn.Active },
    );
    void vscode.window.showInformationMessage(
      `Saved a copy as ${path.basename(destination.fsPath)}. The original was not changed.`,
    );
  }

  private requestBytes(
    document: PdfDocument,
    token: vscode.CancellationToken,
  ): Promise<Uint8Array> {
    const live = livePanels.get(document.uri.toString());
    if (!live?.ready) {
      return Promise.reject(
        new Error("The PDF is not open, so its changes can't be saved."),
      );
    }
    const requestId = `save-${++saveCounter}`;
    return new Promise<Uint8Array>((resolve, reject) => {
      const done = () => {
        clearTimeout(timer);
        cancel.dispose();
        live.pendingSaves.delete(requestId);
      };
      const timer = setTimeout(() => {
        done();
        reject(new Error("The PDF viewer did not respond in time."));
      }, SAVE_TIMEOUT_MS);
      const cancel = token.onCancellationRequested(() => {
        done();
        reject(new vscode.CancellationError());
      });
      live.pendingSaves.set(requestId, {
        resolve: (bytes) => {
          done();
          resolve(bytes);
        },
        reject: (err) => {
          done();
          reject(err);
        },
      });
      void postToWebview(
        live.panel.webview,
        MessageType.PDF_PANEL_SAVE_REQUEST,
        {
          requestId,
        },
      );
    });
  }

  private settleSave(entry: LivePanel, msg: Record<string, unknown>): void {
    const pending =
      typeof msg.requestId === "string"
        ? entry.pendingSaves.get(msg.requestId)
        : undefined;
    if (!pending) return;
    const bytes = fromWebviewBytes(msg.bytes);
    if (bytes) {
      pending.resolve(bytes);
    } else {
      const reason =
        typeof msg.error === "string" ? msg.error : "no data was returned";
      logError(LOG_SCOPE, `Could not prepare the PDF for saving: ${reason}`, {
        toast: false,
      });
      pending.reject(new Error(`The PDF could not be saved: ${reason}`));
    }
  }

  // ── Loading ────────────────────────────────────────────────────────────

  private async sendDocument(
    document: PdfDocument,
    webview: vscode.Webview,
    reload = false,
  ): Promise<void> {
    const uri = document.uri;
    const key = uri.toString();
    const source = document.backupUri ?? uri;
    const fail = (message: string) =>
      void postToWebview(webview, MessageType.PDF_PANEL_ERROR, { message });
    try {
      const stat = await vscode.workspace.fs.stat(source);
      if (stat.size > LARGE_PDF_BYTES && !reload) {
        const mb = Math.round(stat.size / (1024 * 1024));
        const openAnyway = "Open anyway";
        const choice = await vscode.window.showWarningMessage(
          `This PDF is ${mb} MB. Opening it may use a lot of memory.`,
          { modal: true },
          openAnyway,
        );
        if (choice !== openAnyway) {
          fail("Opening was cancelled because the file is large.");
          return;
        }
      }
      const bytes = await vscode.workspace.fs.readFile(source);
      document.backupUri = undefined;
      const fragment = pendingFragments.get(key) ?? uri.fragment;
      pendingFragments.delete(key);
      logInfo(LOG_SCOPE, `Loaded ${source.fsPath} (${bytes.byteLength} bytes)`);
      await postToWebview(webview, MessageType.PDF_PANEL_LOAD, {
        bytes: toPlainBytes(bytes),
        fileName: uri.path.split("/").pop() ?? "document.pdf",
        fragment,
        preRenderPages: getExtensionConfig().pdfPreRenderPages,
        ...(reload ? { reload: true } : {}),
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      logError(LOG_SCOPE, `Could not read ${source.fsPath}: ${reason}`, {
        toast: false,
      });
      fail(`This PDF could not be opened: ${reason}`);
    }
  }
}

/** Push a changed `pdf.preRenderPages` to every open PDF tab. */
function watchPdfSettings(): vscode.Disposable {
  let last = getExtensionConfig().pdfPreRenderPages;
  return onConfigChange((config) => {
    if (config.pdfPreRenderPages === last) return;
    last = config.pdfPreRenderPages;
    for (const live of livePanels.values()) {
      if (!live.ready) continue;
      void postToWebview(live.panel.webview, MessageType.PDF_PANEL_SETTINGS, {
        preRenderPages: last,
      });
    }
  });
}

export function registerPdfEditor(
  context: vscode.ExtensionContext,
): vscode.Disposable {
  const settings = watchPdfSettings();
  const editorProvider = new PdfEditorProvider(context);
  const registration = vscode.window.registerCustomEditorProvider(
    PDF_VIEW_TYPE,
    editorProvider,
    {
      // pdf.js state (scroll, zoom, find, unsaved edits) is expensive to
      // rebuild; the bytes would also be re-sent. One copy per open tab.
      webviewOptions: { retainContextWhenHidden: true },
      supportsMultipleEditorsPerDocument: false,
    },
  );
  return {
    dispose: () => {
      registration.dispose();
      editorProvider.dispose();
      settings.dispose();
    },
  };
}
