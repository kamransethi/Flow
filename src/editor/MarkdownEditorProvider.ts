/**
 * Author: Flux Software
 *
 * Licensed under the GNU Affero General Public License v3.0 (AGPL-3.0). See LICENSE file in the project root for details.
 */

import { releaseEditorContext } from "./handlers/editorContextHandler";
import { flowHtmlAttrs, flowBodyThemeAttr } from "../shared/flowThemeHtml";
import { registerFlowPanel } from "../services/flowThemeBroadcaster";
import * as vscode from "vscode";
import * as path from "path";
import * as os from "os";
import {
  setActiveWebviewPanel,
  getActiveWebviewPanel,
  setActiveDocumentUri,
  fireEditorFocused,
  clearWebviewReady,
} from "../core/activeWebview";
import { createLlmProvider } from "../features/llm/providerFactory";
import { getNonce, webviewHtml } from "./webviewShell";
import {
  affectsWebviewSettings,
  buildWebviewSettingsPayload,
} from "./webviewSettingsSync";
import { MessageType } from "../shared/messageTypes";
import type { SettingsUpdatePayload } from "../shared/payloads/settingsPayloads";
import { ICON_ASSET_DIR } from "../shared/iconRef";
import {
  createMessageRouter,
  postToWebview,
  type MessageRouter,
  type HandlerContext,
} from "./messageRouter";
import {
  DocumentSync,
  type WebviewSettings,
} from "./handlers/documentSyncHandler";
import { ALL_HANDLER_PLUGINS } from "./handlers/index";
import { disposeLinkedContentWatchersForWebview } from "./handlers/linkedContentHandler";
import { registerFlowDocumentHost } from "./flowDocumentHosts";
import type { HostPluginContext } from "./hostPlugin";
// (registerWebview / unregisterWebview injected via IProviderDeps — no circular import)
import { NoteIndexPublisher } from "./noteIndexPublisher";
import { getImageBasePath } from "./utils/pathUtils";
import { getWikilinkDatabase } from "../features/flow/index";
import { buildNavigationResponse } from "./utils/navigationContext";
import { indexDocumentContent } from "../core/graph/indexer";
import { eventBus } from "../core/eventBus";
import { foamIntegration } from "../features/flow/foamIntegration";
import type { UpdateChecker } from "../services/updateChecker";
import * as crypto from "crypto";
import { getExtensionConfig } from "../config/extensionConfig";
import { PRODUCT } from "../shared/productIdentity";
import { logError } from "../core/logger";
import { webviewAssetVersion } from "./assetVersion";
import { noteNeedsMermaid } from "./mermaidDetection";

/**
 * Dependencies injected into MarkdownEditorProvider to avoid a circular import
 * with src/extension.ts.  Extension.ts satisfies this interface at activation
 * time by passing its own registerWebview / unregisterWebview helpers.
 */
export interface IProviderDeps {
  registerWebview: (webview: vscode.Webview) => void;
  unregisterWebview: (webview: vscode.Webview) => void;
  getUpdateChecker: () => UpdateChecker | undefined;
}

/**
 * Custom Text Editor Provider for Markdown files
 * Provides WYSIWYG editing using TipTap in a webview
 */
export class MarkdownEditorProvider implements vscode.CustomTextEditorProvider {
  /** Document sync — edit queuing, feedback-loop prevention, frontmatter handling. */
  readonly sync = new DocumentSync(
    (): WebviewSettings =>
      this.getWebviewSettings() as unknown as WebviewSettings,
  );

  /** Central message router — handler modules register here. */
  readonly router: MessageRouter = createMessageRouter();

  /** The SETTINGS_UPDATE payload (see webviewSettingsSync.ts). */
  private getWebviewSettings(): SettingsUpdatePayload {
    return buildWebviewSettingsPayload();
  }

  public static register(
    context: vscode.ExtensionContext,
    deps: IProviderDeps,
  ): vscode.Disposable {
    const provider = new MarkdownEditorProvider(context, deps);
    const providerRegistration = vscode.window.registerCustomEditorProvider(
      "flow.editor",
      provider,
      {
        webviewOptions: {
          enableFindWidget: true,
          retainContextWhenHidden: false,
        },
        supportsMultipleEditorsPerDocument: false,
      },
    );
    return providerRegistration;
  }

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly deps: IProviderDeps = {
      registerWebview: () => {},
      unregisterWebview: () => {},
      getUpdateChecker: () => undefined,
    },
  ) {
    const pluginCtx: HostPluginContext = {
      extensionContext: this.context,
      sync: this.sync,
      getWebviewSettings: () => this.getWebviewSettings(),
      getUpdateChecker: () => this.deps.getUpdateChecker(),
    };
    for (const plugin of ALL_HANDLER_PLUGINS) {
      plugin.register(this.router, pluginCtx);
    }
  }

  /**
   * Called when our custom editor is opened
   */
  public async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken,
  ): Promise<void> {
    // Setup webview options
    // Allow loading resources from extension and the workspace folder containing the document
    let workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
    // For untitled files, getWorkspaceFolder may not work, so check workspaceFolders
    if (
      !workspaceFolder &&
      document.uri.scheme === "untitled" &&
      vscode.workspace.workspaceFolders &&
      vscode.workspace.workspaceFolders.length > 0
    ) {
      workspaceFolder = vscode.workspace.workspaceFolders[0];
    }
    const localResourceRoots = [this.context.extensionUri];

    if (workspaceFolder) {
      localResourceRoots.push(workspaceFolder.uri);
      // Also include parent directory to allow access to sibling directories
      // This enables markdown files to reference images in ../sibling-folder/
      const workspaceParent = path.dirname(workspaceFolder.uri.fsPath);
      if (workspaceParent && workspaceParent !== workspaceFolder.uri.fsPath) {
        localResourceRoots.push(vscode.Uri.file(workspaceParent));
      }
    } else if (document.uri.scheme === "file") {
      // If not in a workspace but is a file, allow the document's directory
      localResourceRoots.push(
        vscode.Uri.file(path.dirname(document.uri.fsPath)),
      );
    } else {
      // For untitled files without workspace, restrict to the OS temp dir only.
      // Exposing os.homedir() would allow the webview to read any user-accessible file
      // via a crafted vscode-resource:// URL.
      localResourceRoots.push(vscode.Uri.file(os.tmpdir()));
    }

    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots,
    };

    // Show warning dialog for untitled files without workspace
    // Re-check workspaceFolder here since we may have updated it above
    const finalWorkspaceFolder =
      workspaceFolder ||
      (vscode.workspace.workspaceFolders &&
      vscode.workspace.workspaceFolders.length > 0
        ? vscode.workspace.workspaceFolders[0]
        : undefined);
    if (document.uri.scheme === "untitled" && !finalWorkspaceFolder) {
      const imageBasePath = getImageBasePath(document);
      if (imageBasePath) {
        vscode.window.showWarningMessage(
          `You are working without a workspace. Images will be saved to: ${imageBasePath}`,
        );
      }
    }

    // Set webview HTML
    registerFlowPanel(webviewPanel);
    webviewPanel.webview.html = this.getHtmlForWebview(
      webviewPanel.webview,
      document.getText(),
    );
    // Update webview when document changes
    const changeDocumentSubscription = vscode.workspace.onDidChangeTextDocument(
      (e) => {
        if (e.document.uri.toString() === document.uri.toString()) {
          this.sync
            .updateWebview(document, webviewPanel.webview)
            .catch((err: unknown) => {
              logError("[Flow][Editor]", `updateWebview failed: ${err}`, {
                toast: false,
              });
            });
        }
      },
    );

    // Notify webview when document is successfully saved to disk, and refresh links
    const saveDocumentSubscription = vscode.workspace.onDidSaveTextDocument(
      (e) => {
        if (e.uri.toString() === document.uri.toString()) {
          webviewPanel.webview.postMessage({ type: MessageType.SAVED });
          // Re-index and push fresh link data directly — no round-trip via webview
          this.refreshLinksForDocument(document, webviewPanel.webview).catch(
            (err: unknown) => {
              logError(
                "[Flow][Editor]",
                `refreshLinksForDocument failed: ${err}`,
                { toast: false },
              );
            },
          );
        }
      },
    );

    // One publisher per panel: coalesces NOTE_INDEX sends (large payload).
    const noteIndexPublisher = new NoteIndexPublisher({
      send: () => {
        void postToWebview(
          webviewPanel.webview,
          MessageType.NOTE_INDEX,
          foamIntegration.getNoteIndexPayload(document.uri),
        );
      },
      isVisible: () => webviewPanel.visible,
    });

    // Handle messages from webview — scoped to this panel's lifetime, not the global
    // extension lifetime, so each panel's handler is disposed when the panel closes.
    const messageSubscription = webviewPanel.webview.onDidReceiveMessage(
      (e) =>
        void this.handleWebviewMessage(e, document, webviewPanel.webview, () =>
          noteIndexPublisher.onReady(),
        ),
    );

    // Capture the webview reference before any disposal. The .webview getter on
    // WebviewPanel calls assertNotDisposed() — accessing it inside onDidDispose
    // throws "Webview is disposed". Using a captured ref bypasses the getter.
    const capturedWebview = webviewPanel.webview;

    // Register this webview to receive broadcast messages
    this.deps.registerWebview(capturedWebview);

    // Link Integrity Pipeline seam: fixes for a dirty file-backed buffer are
    // serialized through the DocumentSync queue and pushed to this webview
    // (spec 202). Untitled documents are not link targets.
    const flowDocumentHost =
      document.uri.scheme === "file" && document.uri.fsPath
        ? registerFlowDocumentHost({
            document,
            deliverBufferEdit: async (
              newContent: string,
              expectedCurrentText?: string,
            ) => {
              let applied = false;
              await this.sync.enqueueEdit(document.uri.toString(), async () => {
                if (
                  expectedCurrentText !== undefined &&
                  document.getText() !== expectedCurrentText
                ) {
                  return;
                }
                applied = await this.sync.applyEdit(newContent, document);
                if (applied) {
                  await this.sync.updateWebview(
                    document,
                    capturedWebview,
                    true,
                  );
                }
              });
              return applied;
            },
          })
        : { dispose: () => undefined };

    // Track active panel
    setActiveWebviewPanel(webviewPanel);
    setActiveDocumentUri(document.uri);

    // Send initial content to webview
    this.sync
      .updateWebview(document, webviewPanel.webview)
      .catch((err: unknown) => {
        logError("[Flow][Editor]", `initial updateWebview failed: ${err}`, {
          toast: false,
        });
      });

    // Listen for configuration changes and update webview
    const configChangeSubscription = vscode.workspace.onDidChangeConfiguration(
      (e) => {
        if (affectsWebviewSettings(e)) {
          const settings = this.getWebviewSettings();

          webviewPanel.webview.postMessage({
            type: MessageType.SETTINGS_UPDATE,
            ...settings,
          });
        }
      },
    );

    // Tracks visibility across onDidChangeViewState calls so we can detect a
    // hidden→visible transition and push a catch-up NOTE_INDEX (see below).
    let wasPanelVisible = webviewPanel.visible;

    webviewPanel.onDidChangeViewState(() => {
      if (webviewPanel.active) {
        setActiveWebviewPanel(webviewPanel);
        setActiveDocumentUri(document.uri);
        fireEditorFocused(document.uri);
      } else if (getActiveWebviewPanel() === webviewPanel) {
        setActiveWebviewPanel(undefined);
      }

      // The note-index push below only fires while the panel is visible, so
      // any wikilink change that happened while this tab was hidden (e.g. a
      // file was renamed in another tab) never reached this webview. Resync
      // once the panel becomes visible again instead of leaving it stale
      // until the next unrelated index change.
      if (webviewPanel.visible && !wasPanelVisible) {
        noteIndexPublisher.onBecameVisible();
      }
      wasPanelVisible = webviewPanel.visible;
    });

    // Push live wikilink index updates when the note index changes
    const wikilinkIndexDisposable = foamIntegration.onDidChange(() => {
      noteIndexPublisher.onIndexChanged();
    });

    // Cleanup
    webviewPanel.onDidDispose(() => {
      flowDocumentHost.dispose();
      changeDocumentSubscription.dispose();
      saveDocumentSubscription.dispose();
      configChangeSubscription.dispose();
      wikilinkIndexDisposable.dispose();
      noteIndexPublisher.dispose();
      messageSubscription.dispose();
      // Clean up pending edits tracking for this document
      this.sync.cleanup(document.uri.toString());
      // Forget the ready-webview registration + any pending scroll anchor
      clearWebviewReady(document.uri);
      if (getActiveWebviewPanel() === webviewPanel) {
        setActiveWebviewPanel(undefined);
      }
      // Unregister this webview from broadcast messages (use captured ref — see above)
      this.deps.unregisterWebview(capturedWebview);
      // Tear down linked-file watchers this editor owned so they don't leak for
      // the lifetime of the extension host (spec 108 / ADR 0008).
      disposeLinkedContentWatchersForWebview(capturedWebview);
      // The webview may be gone before it can say so: release this editor's
      // slice of the editor-context file here (spec 140 AC8).
      void releaseEditorContext(document.uri.toString());
    });
  }

  /**
   * Re-index the current document and push updated link data to the webview.
   * Called on every save so the Properties panel stays in sync.
   */
  private async refreshLinksForDocument(
    document: vscode.TextDocument,
    webview: vscode.Webview,
  ): Promise<void> {
    try {
      const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
      const workspacePath = workspaceFolder?.uri.fsPath;
      if (!workspacePath) return;

      const db = getWikilinkDatabase(workspacePath);
      if (!db) return;

      const relPath = path
        .relative(workspacePath, document.uri.fsPath)
        .split(path.sep)
        .join("/");
      const content = document.getText();
      const hash = crypto.createHash("sha256").update(content).digest("hex");

      indexDocumentContent(db, relPath, content, hash, false);
      db.resolveLinks();
      db.scheduleSave();
      eventBus.emit({
        type: "graph:reindexed",
        workspacePath,
        documentCount: 0,
        source: "wikilink",
      });

      const references = buildNavigationResponse(db, relPath, workspacePath);
      webview.postMessage({
        type: MessageType.NAVIGATION_CONTEXT_RESULT,
        documentUri: document.uri.toString(),
        headings: [],
        references,
      });
    } catch (err) {
      logError("[Flow][Editor]", `refreshLinksForDocument failed: ${err}`, {
        toast: false,
      });
    }
  }

  /**
   * Handle messages from webview
   */
  private async handleWebviewMessage(
    message: { type: string; [key: string]: unknown },
    document: vscode.TextDocument,
    webview: vscode.Webview,
    sendNoteIndex?: () => void,
  ) {
    // Try registered handlers first (extracted domain modules)
    const ctx: HandlerContext = {
      document,
      webview,
      getConfig: <T>(key: string, defaultValue: T) => {
        const cfg = getExtensionConfig();
        const cfgMap = cfg as unknown as Record<string, unknown>;
        return (key in cfgMap ? cfgMap[key] : defaultValue) as T;
      },
      createLlmProvider,
      sendNoteIndex,
    };
    this.router.route(message, ctx);
  }

  /**
   * Generate HTML for webview
   */
  private getHtmlForWebview(
    webview: vscode.Webview,
    documentText = "",
  ): string {
    const cacheBustToken = webviewAssetVersion(
      this.context.extension?.packageJSON?.version,
    );
    const scriptUri = webview
      .asWebviewUri(
        vscode.Uri.joinPath(this.context.extensionUri, "dist", "webview.js"),
      )
      .toString();
    const styleUri = webview
      .asWebviewUri(
        vscode.Uri.joinPath(this.context.extensionUri, "dist", "webview.css"),
      )
      .toString();
    const mermaidUri = webview
      .asWebviewUri(
        vscode.Uri.joinPath(
          this.context.extensionUri,
          "dist",
          "mermaid.min.js",
        ),
      )
      .toString();
    const emojiDataUri = webview
      .asWebviewUri(
        vscode.Uri.joinPath(
          this.context.extensionUri,
          "dist",
          "emoji-data.json",
        ),
      )
      .toString();
    // Generated icon search index + SVG glyph sets (spec 121), fetched
    // lazily by the webview icon service.
    const iconAssetsBaseUri = webview
      .asWebviewUri(
        vscode.Uri.joinPath(this.context.extensionUri, "dist", ICON_ASSET_DIR),
      )
      .toString();
    // The spreadsheet block loads IronCalc's WebAssembly engine lazily. The
    // webview cannot construct a vscode-resource URI on its own, so inject
    // this resolved URI alongside the other host-provided boot values.
    const ironCalcWasmUri = webview
      .asWebviewUri(
        vscode.Uri.joinPath(
          this.context.extensionUri,
          "dist",
          "ironcalc_bg.wasm",
        ),
      )
      .toString();
    const scriptUriWithVersion = `${scriptUri}${scriptUri.includes("?") ? "&" : "?"}v=${cacheBustToken}`;
    const styleUriWithVersion = `${styleUri}${styleUri.includes("?") ? "&" : "?"}v=${cacheBustToken}`;

    // Read the current theme and About feature flag from config
    const { theme, themePreset, autoUpdateEnabled } = getExtensionConfig();

    // Use a nonce for security
    const nonce = getNonce();
    const mermaidScript = noteNeedsMermaid(documentText)
      ? `        <script nonce="${nonce}" src="${mermaidUri}"></script>\n`
      : "";

    return webviewHtml({
      webview,
      title: PRODUCT.name,
      htmlAttrs: flowHtmlAttrs(theme, themePreset),
      bodyAttrs: `${flowBodyThemeAttr(theme, themePreset)} data-extension-version="${this.context.extension?.packageJSON?.version || ""}" data-auto-update-enabled="${autoUpdateEnabled ? "true" : "false"}"`,
      nonce,
      csp: {
        styles: ["'unsafe-inline'"],
        scripts: ["'wasm-unsafe-eval'"],
        workers: ["blob:"],
        connect: [],
        fonts: ["data:"],
        images: ["https:", "data:", "blob:"],
      },
      head: `  <link href="${styleUriWithVersion}" rel="stylesheet">

        <script nonce="${nonce}">
          window.flowEmojiDataUri = '${emojiDataUri}';
          window.flowIconAssetsBaseUri = ${JSON.stringify(iconAssetsBaseUri)};
          window.FLOW_WASM_URI = ${JSON.stringify(ironCalcWasmUri)};
          window.FLOW_MERMAID_URI = ${JSON.stringify(mermaidUri)};
        </script>`,
      body: `        <div id="frontmatter-panel" class="frontmatter-panel">
          <div class="frontmatter-panel-inner"></div>
        </div>
        <div id="editor-loading" class="editor-loading" role="status">Loading…</div>
        <div id="editor"></div>
        <div id="version-footer"></div>
${mermaidScript}        <script nonce="${nonce}" src="${scriptUriWithVersion}"></script>`,
    });
  }
}
