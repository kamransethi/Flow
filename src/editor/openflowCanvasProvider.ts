/**
 * `.openflow.json` custom editor (spec 174): the airgapped OpenFlowKit canvas
 * bundle (dist/ofk-canvas) on an `OpenflowCanvasDocument`, in its own editor
 * tab, with VS Code dirty state, Save, Save As, Revert and hot-exit backups.
 *
 * The provider keeps a registry of live panels and exposes the agent bridge
 * seam (`postAgentRequest`, `getActiveDocumentInfo`) the agent tools use.
 */
import * as path from "path";
import * as vscode from "vscode";
import { getExtensionConfig } from "../config/extensionConfig";
import { postToWebview } from "../core/postToWebview";
import { logWarn } from "../core/logger";
import { showWarningWithActions } from "../features/notifications";
import {
  canvasFileName,
  canvasNameError,
  normalizeCanvasName,
  suggestedCanvasName,
} from "../shared/ofkCanvasFile";
import { registerFlowPanel } from "../services/flowThemeBroadcaster";
import {
  chromeThemeFor,
  toFlowTheme,
  toFlowThemeMode,
} from "../shared/flowThemeHtml";
import { MessageType } from "../shared/messageTypes";
import type {
  OfkCanvasBridgeRequest,
  OfkCanvasBridgeResult,
} from "../shared/payloads/ofkCanvasPayloads";
import { toErrorMessage } from "../shared/errorUtils";
import {
  AgentRequestBroker,
  buildOpenflowCanvasHtml,
} from "./openflowCanvasBridge";
import { getNonce } from "./webviewShell";
import { handleOpenflowCanvasMessage } from "./handlers/openflowCanvasHandler";
import { OpenflowCanvasDocument } from "./openflowCanvasDocument";
import { OPENFLOW_CANVAS_VIEW_TYPE } from "./openflowCanvasConstants";
import { ofkFenceSessions, ofkLinkedCanvasSessions } from "./ofkFenceCanvas";

export { OPENFLOW_CANVAS_VIEW_TYPE };
export const NEW_OPENFLOW_CANVAS_COMMAND = "flow.newOpenflowCanvas";
export const OPENFLOW_CANVAS_UNAVAILABLE =
  "OpenFlowKit canvas is not available in this build (dist/ofk-canvas is missing). " +
  "In a dev build, run npm run fetch:ofk-canvas, rebuild, and reload the window; " +
  "in an installed build, reinstall Flow Studio.";

interface LivePanel {
  readonly panel: vscode.WebviewPanel;
  readonly uri: vscode.Uri;
  readonly broker: AgentRequestBroker;
  /** The document the canvas last announced (OFK_CANVAS_AGENT_HELLO). */
  hello: unknown;
}

export class OpenflowCanvasProvider implements vscode.CustomEditorProvider<OpenflowCanvasDocument> {
  private readonly changeEmitter = new vscode.EventEmitter<
    vscode.CustomDocumentContentChangeEvent<OpenflowCanvasDocument>
  >();
  readonly onDidChangeCustomDocument = this.changeEmitter.event;

  private readonly panels = new Set<LivePanel>();
  private active: LivePanel | undefined;
  private warnedUnavailable = false;

  constructor(private readonly context: vscode.ExtensionContext) {}

  // ── agent bridge seam (spec 174 P3) ─────────────────────────────────────────

  private target(): LivePanel | undefined {
    return this.active ?? [...this.panels].pop();
  }

  /**
   * Sends `request` to the active canvas and resolves with its result (matched
   * by `request.id`). Never rejects: no open canvas, a closed canvas and the
   * 30s timeout all resolve `{ ok: false, error }`.
   */
  postAgentRequest(
    request: OfkCanvasBridgeRequest,
  ): Promise<OfkCanvasBridgeResult> {
    const target = this.target();
    if (!target) {
      return Promise.resolve({
        id: request.id,
        ok: false,
        error: "No OpenFlowKit canvas tab is open",
      });
    }
    return target.broker.request(request, (req) =>
      postToWebview(
        target.panel.webview,
        MessageType.OFK_CANVAS_AGENT_REQUEST,
        { request: req },
      ),
    );
  }

  /** The last document the active canvas announced; undefined with no tab open. */
  getActiveDocumentInfo(): unknown {
    return this.target()?.hello;
  }

  // ── CustomEditorProvider ────────────────────────────────────────────────────

  async openCustomDocument(
    uri: vscode.Uri,
    openContext: vscode.CustomDocumentOpenContext,
    _token: vscode.CancellationToken,
  ): Promise<OpenflowCanvasDocument> {
    const document = await OpenflowCanvasDocument.open(
      uri,
      openContext.backupId,
    );
    const sub = document.onDidChangeContent(() =>
      this.changeEmitter.fire({ document }),
    );
    const key = uri.toString();
    this.documents.set(key, document);
    document.onDidDispose(() => {
      sub.dispose();
      this.documents.delete(key);
    });
    return document;
  }

  private readonly documents = new Map<string, OpenflowCanvasDocument>();

  /** The live text (saved or unsaved) of the open canvas document at `uri`. */
  getDocumentText(uri: vscode.Uri): string | undefined {
    return this.documents.get(uri.toString())?.text;
  }

  /** Persist an open canvas document and clear its dirty state. */
  async saveDocument(uri: vscode.Uri): Promise<boolean> {
    const document = this.documents.get(uri.toString());
    if (!document) return false;
    try {
      const live = [...this.panels].find(
        (entry) => entry.uri.toString() === uri.toString(),
      );
      if (live?.panel.active) {
        // The workbench owns custom-editor dirty state and only clears it
        // when it runs the save itself.
        await vscode.commands.executeCommand("workbench.action.files.save");
      }
      if (document.isDirty) await document.save();
      return true;
    } catch (err) {
      logWarn("openflow-canvas", `Save failed: ${toErrorMessage(err)}`);
      return false;
    }
  }

  /** True when the canvas bundle shipped in this build (spec 254). */
  async hasCanvasBundle(): Promise<boolean> {
    return (await this.readIndexHtml()) !== undefined;
  }

  private async readIndexHtml(): Promise<string | undefined> {
    const file = vscode.Uri.joinPath(
      this.context.extensionUri,
      "dist",
      "ofk-canvas",
      "index.html",
    );
    try {
      return new TextDecoder("utf-8").decode(
        await vscode.workspace.fs.readFile(file),
      );
    } catch (err) {
      logWarn(
        "openflow-canvas",
        `Canvas bundle missing: ${toErrorMessage(err)}`,
      );
      return undefined;
    }
  }

  /** R9: no bundle in this build; say so once and open the file as text. */
  private async fallBackToTextEditor(
    document: OpenflowCanvasDocument,
    webviewPanel: vscode.WebviewPanel,
  ): Promise<void> {
    if (!this.warnedUnavailable) {
      this.warnedUnavailable = true;
      void showWarningWithActions(OPENFLOW_CANVAS_UNAVAILABLE);
    }
    try {
      await vscode.commands.executeCommand(
        "vscode.openWith",
        document.uri,
        "default",
      );
    } catch (err) {
      logWarn(
        "openflow-canvas",
        `Text fallback failed: ${toErrorMessage(err)}`,
      );
    }
    // VS Code still owns the custom editor's overlay webview until
    // resolveCustomEditor has returned; disposing it synchronously throws
    // "OverlayWebview has been disposed" in the workbench. Close the tab on
    // the next turn, once the workbench has finished resolving the editor.
    setTimeout(() => {
      try {
        webviewPanel.dispose();
      } catch (err) {
        logWarn(
          "openflow-canvas",
          `Canvas fallback cleanup failed: ${toErrorMessage(err)}`,
        );
      }
    }, 0);
  }

  async resolveCustomEditor(
    document: OpenflowCanvasDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken,
  ): Promise<void> {
    const indexHtml = await this.readIndexHtml();
    if (indexHtml === undefined) {
      await this.fallBackToTextEditor(document, webviewPanel);
      return;
    }

    const webview = webviewPanel.webview;
    const canvasRoot = vscode.Uri.joinPath(
      this.context.extensionUri,
      "dist",
      "ofk-canvas",
    );
    webview.options = { enableScripts: true, localResourceRoots: [canvasRoot] };
    registerFlowPanel(webviewPanel);
    webviewPanel.title = path.basename(document.uri.fsPath);
    const baseName = path.basename(document.uri.fsPath);
    const displayName = baseName.replace(/(\.openflow)?\.json$/i, "");
    const showApply = Boolean(
      ofkFenceSessions.get(document.uri) ||
      ofkLinkedCanvasSessions.get(document.uri),
    );
    webview.html = buildOpenflowCanvasHtml(
      indexHtml,
      webview.asWebviewUri(canvasRoot).toString(),
      webview.cspSource,
      {
        nonce: getNonce(),
        title: displayName,
        theme: toFlowTheme(
          chromeThemeFor(toFlowThemeMode(getExtensionConfig().theme)),
        ),
        showApply,
      },
    );

    const live: LivePanel = {
      panel: webviewPanel,
      uri: document.uri,
      broker: new AgentRequestBroker(),
      hello: undefined,
    };
    this.panels.add(live);
    this.active = live;

    const messages = webview.onDidReceiveMessage((msg: unknown) => {
      handleOpenflowCanvasMessage(msg, {
        ready: () => {
          void postToWebview(webview, MessageType.OFK_CANVAS_LOAD, {
            text: document.text,
            theme: toFlowTheme(
              chromeThemeFor(toFlowThemeMode(getExtensionConfig().theme)),
            ),
          });
        },
        changed: (text) => {
          document.applyEdit(text);
        },
        agentResult: (result) => {
          live.broker.resolve(result);
        },
        agentHello: (info) => {
          live.hello = info;
        },
        applyToNote: () => {
          void vscode.commands.executeCommand(
            "flow.applyOpenflowCanvasToNote",
            document.uri,
          );
        },
        save: () => {
          void document.save().then(
            () => {
              void postToWebview(webview, MessageType.OFK_CANVAS_SAVED, {
                ok: true,
              });
            },
            (error) => {
              const reason = toErrorMessage(error);
              logWarn("openflow-canvas", `Save failed: ${reason}`);
              void postToWebview(webview, MessageType.OFK_CANVAS_SAVED, {
                ok: false,
                error: reason,
              });
            },
          );
        },
      });
    });
    const replaced = document.onDidReplace((text) => {
      void postToWebview(webview, MessageType.OFK_CANVAS_REPLACE, { text });
    });
    const watcher = this.watchExternalChanges(document);
    const views = webviewPanel.onDidChangeViewState((e) => {
      if (e.webviewPanel.active) this.active = live;
    });
    webviewPanel.onDidDispose(() => {
      messages.dispose();
      replaced.dispose();
      watcher.dispose();
      views.dispose();
      live.broker.failAll("The canvas was closed");
      this.panels.delete(live);
      if (this.active === live) this.active = undefined;
    });
  }

  /** A clean document follows the file on disk (git, another editor). */
  private watchExternalChanges(
    document: OpenflowCanvasDocument,
  ): vscode.Disposable {
    const watcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(
        vscode.Uri.file(path.dirname(document.uri.fsPath)),
        path.basename(document.uri.fsPath),
      ),
    );
    const onChange = async () => {
      if (document.isDirty) return;
      try {
        const disk = new TextDecoder("utf-8").decode(
          await vscode.workspace.fs.readFile(document.uri),
        );
        if (disk !== document.text) await document.revert();
      } catch (err) {
        logWarn("openflow-canvas", `Reload failed: ${toErrorMessage(err)}`);
      }
    };
    const sub = watcher.onDidChange(() => void onChange());
    return {
      dispose: () => {
        sub.dispose();
        watcher.dispose();
      },
    };
  }

  saveCustomDocument(
    document: OpenflowCanvasDocument,
    cancellation: vscode.CancellationToken,
  ): Thenable<void> {
    const live = [...this.panels].find(
      (entry) => entry.uri.toString() === document.uri.toString(),
    );
    return document.save(cancellation).then(
      () => {
        if (live) {
          void postToWebview(live.panel.webview, MessageType.OFK_CANVAS_SAVED, {
            ok: true,
          });
        }
      },
      (error: unknown) => {
        const reason = toErrorMessage(error);
        logWarn("openflow-canvas", `Save failed: ${reason}`);
        if (live) {
          void postToWebview(live.panel.webview, MessageType.OFK_CANVAS_SAVED, {
            ok: false,
            error: reason,
          });
        }
        throw error;
      },
    );
  }

  saveCustomDocumentAs(
    document: OpenflowCanvasDocument,
    destination: vscode.Uri,
    cancellation: vscode.CancellationToken,
  ): Thenable<void> {
    return document.saveAs(destination, cancellation);
  }

  revertCustomDocument(
    document: OpenflowCanvasDocument,
    cancellation: vscode.CancellationToken,
  ): Thenable<void> {
    return document.revert(cancellation);
  }

  backupCustomDocument(
    document: OpenflowCanvasDocument,
    context: vscode.CustomDocumentBackupContext,
    cancellation: vscode.CancellationToken,
  ): Thenable<vscode.CustomDocumentBackup> {
    return document.backup(context.destination, cancellation);
  }
}

/** The provider the extension registered; the agent tools reach the canvas through it. */
let registered: OpenflowCanvasProvider | undefined;
export function getOpenflowCanvasProvider():
  OpenflowCanvasProvider | undefined {
  return registered;
}

async function canvasFileExists(uri: vscode.Uri): Promise<boolean> {
  try {
    await vscode.workspace.fs.stat(uri);
    return true;
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    const message = error instanceof Error ? error.message : String(error);
    if (
      code === "FileNotFound" ||
      code === "ENOENT" ||
      /FileNotFound|ENOENT|no such file/i.test(message)
    ) {
      return false;
    }
    throw error;
  }
}

/** Prompts for a new canvas name in `folder`, re-prompting on invalid or taken names. */
export async function promptOpenflowCanvasTarget(
  folder: vscode.Uri,
): Promise<{ name: string; target: vscode.Uri } | undefined> {
  let suggestion = "diagram";
  let promptNote: string | undefined;
  for (;;) {
    const raw = await vscode.window.showInputBox({
      prompt:
        promptNote ?? `Name of the new OpenFlowKit canvas in ${folder.fsPath}`,
      value: suggestion,
      validateInput: (value) => canvasNameError(value),
    });
    if (raw === undefined) return undefined;
    const invalid = canvasNameError(raw);
    if (invalid) {
      promptNote = invalid;
      suggestion = raw;
      continue;
    }
    const name = normalizeCanvasName(raw);
    const target = vscode.Uri.joinPath(folder, canvasFileName(name));
    if (!(await canvasFileExists(target))) return { name, target };
    promptNote = `${canvasFileName(name)} already exists here. Choose another name.`;
    suggestion = suggestedCanvasName(name);
  }
}

/**
 * Canonical empty OpenFlowKit document text (spec 254): the same
 * `openflowkit.scene` v1 shape the canvas itself creates for a new diagram,
 * as pretty JSON. A new canvas file must never be 0 bytes — blank is only
 * meaningful inside the canvas adapter, and the JSON editor (the
 * missing-bundle fallback) reports an empty file as a JSON error.
 */
export function emptyOpenflowCanvasText(
  name: string,
  now: Date = new Date(),
): string {
  const stamp = now.toISOString();
  const document = {
    format: "openflowkit.scene",
    schemaVersion: 1,
    id: "ofk-canvas",
    name: name.trim() || "Untitled diagram",
    createdAt: stamp,
    updatedAt: stamp,
    pages: [
      {
        id: "page-1",
        name: "Page 1",
        diagramKind: "flowchart",
        layers: [
          { id: "default", name: "Default", visible: true, locked: false },
        ],
        nodes: [],
        connectors: [],
        metadata: {},
        extensions: {},
      },
    ],
    metadata: {},
    extensions: {},
  };
  return `${JSON.stringify(document, null, 2)}\n`;
}

/** Writes a new canvas file holding a valid empty OpenFlowKit document. */
export async function writeEmptyOpenflowCanvasFile(
  target: vscode.Uri,
  name: string,
): Promise<void> {
  await vscode.workspace.fs.writeFile(
    target,
    Uint8Array.from(new TextEncoder().encode(emptyOpenflowCanvasText(name))),
  );
}

/**
 * Spec 252: refuse creation up front when this build has no canvas bundle,
 * instead of creating a file (and a note embed) that can only open as a
 * broken JSON tab. Returns true when creation may proceed.
 */
export async function ensureOpenflowCanvasAvailable(): Promise<boolean> {
  const provider = getOpenflowCanvasProvider();
  if (provider && (await provider.hasCanvasBundle())) return true;
  logWarn(
    "openflow-canvas",
    "Canvas creation refused: bundle missing in this build",
  );
  void showWarningWithActions(OPENFLOW_CANVAS_UNAVAILABLE);
  return false;
}

/** Creates an empty canvas beside the given note; undefined when cancelled. */
export async function createOpenflowCanvasBesideNote(
  noteUri: vscode.Uri,
): Promise<
  { name: string; target: vscode.Uri; relativePath: string } | undefined
> {
  if (noteUri.scheme !== "file" || !noteUri.fsPath) {
    void showWarningWithActions(
      "Save this note before creating an OpenFlowKit canvas.",
    );
    return undefined;
  }
  if (!(await ensureOpenflowCanvasAvailable())) return undefined;
  const folder = vscode.Uri.file(path.dirname(noteUri.fsPath));
  const picked = await promptOpenflowCanvasTarget(folder);
  if (!picked) return undefined;
  await writeEmptyOpenflowCanvasFile(picked.target, picked.name);
  return {
    ...picked,
    relativePath: `./${path.basename(picked.target.fsPath)}`,
  };
}

/** Create an empty `<name>.openflow.json` beside the active note (or in the workspace root) and open it. */
export async function createOpenflowCanvasFile(): Promise<void> {
  const active = vscode.window.activeTextEditor?.document.uri;
  const folder =
    active && active.scheme === "file"
      ? vscode.Uri.file(path.dirname(active.fsPath))
      : vscode.workspace.workspaceFolders?.[0]?.uri;
  if (!folder) {
    void showWarningWithActions("Open a folder to create a canvas");
    return;
  }
  try {
    if (!(await ensureOpenflowCanvasAvailable())) return;
    const picked = await promptOpenflowCanvasTarget(folder);
    if (!picked) return;
    await writeEmptyOpenflowCanvasFile(picked.target, picked.name);
    await vscode.commands.executeCommand(
      "vscode.openWith",
      picked.target,
      OPENFLOW_CANVAS_VIEW_TYPE,
    );
  } catch (error) {
    logWarn(
      "openflow-canvas",
      `Failed to create canvas: ${toErrorMessage(error)}`,
    );
    void showWarningWithActions("Could not create the OpenFlowKit canvas.");
  }
}

export function registerOpenflowCanvasEditor(
  context: vscode.ExtensionContext,
): vscode.Disposable[] {
  const provider = new OpenflowCanvasProvider(context);
  registered = provider;
  return [
    vscode.window.registerCustomEditorProvider(
      OPENFLOW_CANVAS_VIEW_TYPE,
      provider,
      {
        webviewOptions: { retainContextWhenHidden: true },
        supportsMultipleEditorsPerDocument: false,
      },
    ),
    vscode.commands.registerCommand(NEW_OPENFLOW_CANVAS_COMMAND, () =>
      createOpenflowCanvasFile(),
    ),
    {
      dispose: () => {
        registered = undefined;
      },
    },
  ];
}
