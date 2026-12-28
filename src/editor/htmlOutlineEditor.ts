/**
 * Spec 158 / ADR 0014: "Flow Outline", the opt-in custom text editor for
 * `.html` / `.htm` (`priority: "default"`, like the other Flow editors).
 *
 * The TextDocument is the source of truth, as for `.bpmn`: VS Code owns dirty
 * state, save, revert, undo and hot exit. The webview sends field edits
 * (`HTML_OUTLINE_EDIT`); the host turns each into one minimal source
 * replacement (`htmlOutlineModel.ts`) and applies it as a WorkspaceEdit.
 * Every document change re-sends the outline (`HTML_OUTLINE_LOAD`), with a new
 * preview page only when the markup outside the text changed.
 */
import * as vscode from "vscode";
import { attachFlowPanel, flowWebviewOptions } from "./flowPanel";
import { getExtensionConfig } from "../config/extensionConfig";
import { postToWebview } from "../core/postToWebview";
import { logWarn } from "../core/logger";
import { showWarningWithActions } from "../core/notifications";
import {
  MessageType,
  type WebviewToHostPayloadMap,
} from "../shared/messageTypes";
import type { HtmlOutlineEdit } from "../shared/htmlOutline";
import {
  isHtmlOutlinePrefKey,
  sanitizeHtmlOutlinePrefs,
  type HtmlOutlinePrefKey,
  type HtmlOutlinePrefs,
} from "../shared/htmlOutlinePrefs";
import { getNonce } from "./webviewShell";
import {
  applyTextEdits,
  markupSignature,
  parseHtmlOutline,
  type ParsedHtmlOutline,
} from "./htmlOutlineModel";
import { buildPreviewDocument } from "./htmlOutlinePreviewHtml";
import {
  inlineLocalResources,
  type ResourceReader,
} from "./htmlOutlineResources";
import { buildHtmlOutlinePanelHtml } from "./htmlOutlinePanelHtml";
import { runGitSyncWithStatus } from "../features/gitSync/gitSyncService";

export const HTML_OUTLINE_VIEW_TYPE = "flow.htmlOutline";

const CHANGE_DEBOUNCE_MS = 120;
export const PREFS_KEY = "flow.htmlOutline.prefs";

/** What the session needs from VS Code; injected so Jest can drive it. */
export interface HtmlOutlineSessionDeps {
  document: vscode.TextDocument;
  webview: Pick<vscode.Webview, "postMessage">;
  nonce: string;
  /** POSIX path of the file's folder, for resolving its relative resources. */
  baseDir: string;
  /** Folders a resource must sit in to be inlined into the preview. */
  roots: readonly string[];
  readResource: ResourceReader;
  applyEdit(edit: vscode.WorkspaceEdit): Thenable<boolean>;
  showSource(range: vscode.Range): Thenable<unknown>;
  openAsText(): Thenable<unknown>;
  /** Opens the saved file in the OS default browser. */
  openInBrowser(): Thenable<unknown>;
  /** Document undo / redo (spec 163: Cmd/Ctrl+Z on the slide). */
  undo(redo: boolean): Thenable<unknown>;
  /** Remembered toggles, read from globalState (spec 163). */
  getPrefs(): HtmlOutlinePrefs;
  setPref(key: HtmlOutlinePrefKey, value: boolean): Thenable<unknown>;
  /** Flips full screen and the maximised editor group together. */
  toggleFullScreen(): Thenable<unknown>;
  save(): Thenable<unknown>;
  gitSync(commitMessage: string): Promise<void>;
}

function isOutlineEdit(value: unknown): value is HtmlOutlineEdit {
  const e = value as Partial<HtmlOutlineEdit> | null;
  return (
    typeof e === "object" &&
    e !== null &&
    typeof e.id === "number" &&
    typeof e.before === "string" &&
    typeof e.after === "string"
  );
}

function fileNameOf(uri: vscode.Uri): string {
  return uri.path.split("/").pop() ?? uri.path;
}

export class HtmlOutlineSession {
  private parsed: ParsedHtmlOutline | null = null;
  private parsedVersion = -1;
  /** Markup signature of the last preview page sent. */
  private sentSignature: string | null = null;
  private loadSeq = 0;
  private reportedSkips = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Messages run one after another, so a save never overtakes an edit. */
  private queue: Promise<void> = Promise.resolve();
  /** This panel turned full screen on and has not turned it off. */
  private fullScreen = false;

  constructor(private readonly deps: HtmlOutlineSessionDeps) {}

  private current(): ParsedHtmlOutline {
    const { document } = this.deps;
    if (!this.parsed || this.parsedVersion !== document.version) {
      this.parsed = parseHtmlOutline(document.getText());
      this.parsedVersion = document.version;
    }
    return this.parsed;
  }

  /** Sends the outline; the preview page only on first load or a markup change. */
  async load(notice?: string): Promise<void> {
    const { document, webview, nonce } = this.deps;
    const seq = ++this.loadSeq;
    try {
      const version = document.version;
      const text = document.getText();
      const parsed = this.current();
      const signature = markupSignature(text, parsed);
      let previewHtml: string | undefined;
      if (signature !== this.sentSignature) {
        const inlined = await inlineLocalResources(
          buildPreviewDocument(text, parsed, { nonce }),
          {
            baseDir: this.deps.baseDir,
            roots: this.deps.roots,
            read: this.deps.readResource,
          },
        );
        previewHtml = inlined.html;
        this.reportSkipped(inlined.skipped);
      }
      // A newer load started while resources were read; it answers instead.
      if (seq !== this.loadSeq) return;
      if (previewHtml !== undefined) this.sentSignature = signature;
      await postToWebview(webview, MessageType.HTML_OUTLINE_LOAD, {
        version,
        dirty: document.isDirty,
        fileName: fileNameOf(document.uri),
        outline: parsed.outline,
        prefs: this.deps.getPrefs(),
        ...(previewHtml !== undefined ? { previewHtml } : {}),
        ...(notice ? { notice } : {}),
      });
    } catch (error) {
      if (seq !== this.loadSeq) return;
      await postToWebview(webview, MessageType.HTML_OUTLINE_ERROR, {
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private reportSkipped(refs: readonly string[]): void {
    const fresh = refs.filter((r) => !this.reportedSkips.has(r));
    if (fresh.length === 0) return;
    for (const r of fresh) this.reportedSkips.add(r);
    logWarn(
      "htmlOutline",
      `Preview of ${this.deps.document.uri.fsPath} could not load: ${fresh.join(", ")} (missing, outside the workspace, too large or not an image, font, stylesheet or script).`,
    );
  }

  /** A document change from anywhere (our edits included), debounced. */
  documentChanged(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.load(), CHANGE_DEBOUNCE_MS);
  }

  async edit(
    payload: WebviewToHostPayloadMap[typeof MessageType.HTML_OUTLINE_EDIT],
  ): Promise<boolean> {
    const { document } = this.deps;
    const result = applyTextEdits(this.current(), payload.edits);
    if (!result.ok) {
      logWarn(
        "htmlOutline",
        `Edit refused in ${document.uri.fsPath}: ${result.reason}`,
      );
      await this.load(
        `Your last change was not applied. ${result.reason} The outline now shows the file as it is.`,
      );
      return false;
    }
    if (result.replacements.length === 0) {
      // Nothing to write; answer anyway so the panel can send its next edit.
      await this.load();
      return true;
    }
    const edit = new vscode.WorkspaceEdit();
    for (const r of result.replacements) {
      edit.replace(
        document.uri,
        new vscode.Range(
          document.positionAt(r.start),
          document.positionAt(r.end),
        ),
        r.text,
      );
    }
    const ok = await this.deps.applyEdit(edit);
    if (!ok) {
      logWarn(
        "htmlOutline",
        `Could not apply an outline edit to ${document.uri.fsPath}`,
      );
      await this.load(
        "Your last change could not be written to the file. Check that it is not read-only, then try again.",
      );
    }
    return ok;
  }

  async revealSource(id: number): Promise<void> {
    const seg = this.current().segments[id];
    if (!seg) return;
    const { document } = this.deps;
    const from = seg.units[seg.first]?.start ?? seg.start;
    const to = seg.units[seg.last]?.end ?? seg.end;
    await this.deps.showSource(
      new vscode.Range(document.positionAt(from), document.positionAt(to)),
    );
  }

  handleMessage(
    msg: { type?: string } & Record<string, unknown>,
  ): Promise<void> {
    const run = this.queue.then(() => this.dispatch(msg));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async dispatch(
    msg: { type?: string } & Record<string, unknown>,
  ): Promise<void> {
    switch (msg?.type) {
      case MessageType.HTML_OUTLINE_READY:
        // A fresh webview (retain off after hide/show) has no preview DOM yet.
        this.sentSignature = null;
        await this.load();
        break;
      case MessageType.HTML_OUTLINE_EDIT: {
        const edits = Array.isArray(msg.edits)
          ? msg.edits.filter(isOutlineEdit)
          : [];
        const save = msg.save === true;
        if (typeof msg.version === "number" && (edits.length > 0 || save)) {
          const written = await this.edit({ version: msg.version, edits });
          if (save && written) {
            await this.deps.save();
            await this.load();
          }
        }
        break;
      }
      case MessageType.HTML_OUTLINE_REVEAL_SOURCE:
        if (typeof msg.id === "number") await this.revealSource(msg.id);
        break;
      case MessageType.HTML_OUTLINE_UNDO:
        await this.deps.undo(msg.redo === true);
        break;
      case MessageType.HTML_OUTLINE_PREF:
        if (isHtmlOutlinePrefKey(msg.key) && typeof msg.value === "boolean") {
          await this.deps.setPref(msg.key, msg.value);
        }
        break;
      case MessageType.HTML_OUTLINE_FULL_SCREEN:
        if (typeof msg.on === "boolean") await this.setFullScreen(msg.on);
        break;
      case MessageType.HTML_OUTLINE_OPEN:
        if (msg.as === "text") {
          await this.deps.openAsText();
        } else if (msg.as === "browser") {
          // The browser reads the file, so unsaved edits go to disk first.
          if (this.deps.document.isDirty) await this.deps.save();
          await this.deps.openInBrowser();
        }
        break;
      case MessageType.TRIGGER_GIT_SYNC:
        if (typeof msg.commitMessage === "string") {
          await this.deps.gitSync(msg.commitMessage);
          await this.load();
        }
        break;
    }
  }

  /** Toggles only when the state really changes, so it never double-flips. */
  private async setFullScreen(on: boolean): Promise<void> {
    if (on === this.fullScreen) return;
    this.fullScreen = on;
    await this.deps.toggleFullScreen();
  }

  dispose(): void {
    clearTimeout(this.timer);
    if (this.fullScreen) {
      this.fullScreen = false;
      void this.deps.toggleFullScreen();
    }
  }
}

export class HtmlOutlineEditorProvider
  implements vscode.CustomTextEditorProvider
{
  constructor(private readonly context: vscode.ExtensionContext) {}

  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken,
  ): Promise<void> {
    const webview = webviewPanel.webview;
    const folder = vscode.Uri.joinPath(document.uri, "..");
    // The page's own resources reach the preview inlined (htmlOutlineResources.ts),
    // so the webview itself only loads the extension's bundles.
    webview.options = flowWebviewOptions(this.context.extensionUri);
    const roots = [
      folder,
      ...(vscode.workspace.workspaceFolders ?? []).map((f) => f.uri),
    ]
      .filter((u) => u.scheme === document.uri.scheme)
      .map((u) => u.path);

    const nonce = getNonce();
    const fileName = fileNameOf(document.uri);
    webview.html = buildHtmlOutlinePanelHtml(
      webview,
      this.context.extensionUri,
      {
        nonce,
        title: fileName,
        theme: getExtensionConfig().theme,
      },
      getExtensionConfig().themePreset,
    );

    const session = new HtmlOutlineSession({
      document,
      webview,
      nonce,
      baseDir: folder.path.replace(/\/$/, ""),
      roots,
      readResource: async (path) => {
        try {
          return await vscode.workspace.fs.readFile(
            document.uri.with({ path, query: "", fragment: "" }),
          );
        } catch {
          return undefined;
        }
      },
      applyEdit: (edit) => vscode.workspace.applyEdit(edit),
      showSource: (range) =>
        vscode.window.showTextDocument(document, {
          viewColumn: vscode.ViewColumn.Beside,
          selection: range,
          preserveFocus: false,
        }),
      save: () => document.save(),
      gitSync: (message) => runGitSyncWithStatus(document, message),
      getPrefs: () =>
        sanitizeHtmlOutlinePrefs(this.context.globalState.get(PREFS_KEY)),
      setPref: (key, value) =>
        this.context.globalState.update(PREFS_KEY, {
          ...sanitizeHtmlOutlinePrefs(this.context.globalState.get(PREFS_KEY)),
          [key]: value,
        }),
      toggleFullScreen: async () => {
        await vscode.commands.executeCommand(
          "workbench.action.toggleFullScreen",
        );
        await vscode.commands.executeCommand(
          "workbench.action.toggleMaximizeEditorGroup",
        );
      },
      undo: (redo) => vscode.commands.executeCommand(redo ? "redo" : "undo"),
      openInBrowser: async () => {
        if (document.uri.scheme !== "file") {
          void showWarningWithActions(
            "Open in browser works for files on this computer, not remote or virtual workspaces.",
          );
          return;
        }
        await vscode.env.openExternal(document.uri);
      },
      openAsText: () =>
        vscode.commands.executeCommand(
          "vscode.openWith",
          document.uri,
          "default",
        ),
    });

    const docChange = vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.document.uri.toString() !== document.uri.toString()) return;
      if (e.contentChanges.length === 0) return;
      session.documentChanged();
    });
    const saved = vscode.workspace.onDidSaveTextDocument((d) => {
      if (d.uri.toString() === document.uri.toString()) void session.load();
    });
    attachFlowPanel(webviewPanel, {
      document,
      onMessage: async (msg) => {
        await session.handleMessage(msg);
      },
    });

    webviewPanel.onDidDispose(() => {
      session.dispose();
      docChange.dispose();
      saved.dispose();
    });
  }
}

export function registerHtmlOutlineEditor(
  context: vscode.ExtensionContext,
): vscode.Disposable {
  return vscode.window.registerCustomEditorProvider(
    HTML_OUTLINE_VIEW_TYPE,
    new HtmlOutlineEditorProvider(context),
    {
      webviewOptions: { retainContextWhenHidden: false },
      supportsMultipleEditorsPerDocument: false,
    },
  );
}
