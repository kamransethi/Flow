/**
 * Document model of the `.openflow.json` OpenFlowKit canvas editor (spec 174).
 *
 * The canvas reports its canonical document text on every change
 * (OFK_CANVAS_CHANGED); `applyEdit` records it and fires `onDidChangeContent`,
 * which the provider turns into a CustomDocumentContentChangeEvent so VS Code
 * shows the dirty dot and handles Save, Save As, Revert and hot-exit backups.
 * Undo/redo stays inside the canvas; VS Code's undo stack is not used.
 */

import * as vscode from "vscode";

const decoder = new TextDecoder("utf-8");
const encoder = new TextEncoder();

async function readText(uri: vscode.Uri): Promise<string> {
  try {
    return decoder.decode(await vscode.workspace.fs.readFile(uri));
  } catch (err) {
    // A brand-new (untitled) file has nothing on disk yet.
    if (uri.scheme === "untitled") return "";
    throw err;
  }
}

export class OpenflowCanvasDocument implements vscode.CustomDocument {
  /**
   * Open `uri`, or restore the unsaved state from a hot-exit backup when VS
   * Code passes `backupId`.
   */
  static async open(
    uri: vscode.Uri,
    backupId?: string,
  ): Promise<OpenflowCanvasDocument> {
    const saved = await readText(uri);
    const current = backupId
      ? await readText(vscode.Uri.parse(backupId))
      : saved;
    return new OpenflowCanvasDocument(uri, current, saved);
  }

  private readonly changeEmitter = new vscode.EventEmitter<void>();
  /** The user changed the document; it is now dirty. */
  readonly onDidChangeContent = this.changeEmitter.event;

  private readonly replaceEmitter = new vscode.EventEmitter<string>();
  /** The host replaced the text (revert); webviews must show `text`. */
  readonly onDidReplace = this.replaceEmitter.event;

  private readonly disposeEmitter = new vscode.EventEmitter<void>();
  readonly onDidDispose = this.disposeEmitter.event;

  private constructor(
    readonly uri: vscode.Uri,
    private current: string,
    private saved: string,
  ) {}

  /** The text as it should be shown and saved. */
  get text(): string {
    return this.current;
  }

  get isDirty(): boolean {
    return this.current !== this.saved;
  }

  /** Record text from the webview. Returns false when nothing changed. */
  applyEdit(text: string): boolean {
    if (text === this.current) return false;
    this.current = text;
    this.changeEmitter.fire();
    return true;
  }

  async save(_cancellation?: vscode.CancellationToken): Promise<void> {
    await vscode.workspace.fs.writeFile(this.uri, encoder.encode(this.current));
    this.saved = this.current;
  }

  async saveAs(
    target: vscode.Uri,
    _cancellation?: vscode.CancellationToken,
  ): Promise<void> {
    await vscode.workspace.fs.writeFile(target, encoder.encode(this.current));
  }

  /** Discard unsaved changes: reload the file and tell the webviews. */
  async revert(_cancellation?: vscode.CancellationToken): Promise<void> {
    const text = await readText(this.uri);
    this.saved = text;
    this.current = text;
    this.replaceEmitter.fire(text);
  }

  async backup(
    destination: vscode.Uri,
    _cancellation?: vscode.CancellationToken,
  ): Promise<vscode.CustomDocumentBackup> {
    await vscode.workspace.fs.writeFile(
      destination,
      encoder.encode(this.current),
    );
    return {
      id: destination.toString(),
      delete: () => {
        void Promise.resolve(vscode.workspace.fs.delete(destination)).catch(
          () => undefined,
        );
      },
    };
  }

  dispose(): void {
    this.disposeEmitter.fire();
    this.changeEmitter.dispose();
    this.replaceEmitter.dispose();
    this.disposeEmitter.dispose();
  }
}
