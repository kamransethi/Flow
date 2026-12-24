/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import * as path from "path";
import * as vscode from "vscode";

export class FlowWatcher implements vscode.Disposable {
  private disposables: vscode.Disposable[] = [];

  constructor(
    private filePatterns: Array<string | vscode.RelativePattern>,
    private onFileChanged: (uri: vscode.Uri) => void,
    private onFileDeleted: (uri: vscode.Uri) => void,
  ) {}

  start(): void {
    const patterns =
      this.filePatterns.length > 0 ? this.filePatterns : ["**/*.md"];
    for (const pattern of patterns) {
      const watcher = vscode.workspace.createFileSystemWatcher(pattern);
      this.disposables.push(
        watcher.onDidChange((uri) => this.onFileChanged(uri)),
        watcher.onDidCreate((uri) => this.onFileChanged(uri)),
        watcher.onDidDelete((uri) => this.onFileDeleted(uri)),
        watcher,
      );
    }
  }

  dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables = [];
  }
}

/**
 * Watches every file in a workspace folder for creation and deletion (not
 * content changes) and reports them in batches, so link health can react
 * when an image, PDF or other linked file appears or disappears. Markdown
 * files are left to FlowWatcher. The caller decides which paths matter (only
 * files a link points at), so busy build output costs one set lookup each.
 */
export class LinkedFileWatcher implements vscode.Disposable {
  private disposables: vscode.Disposable[] = [];
  private pending = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly workspacePath: string,
    private readonly onBatch: (relPaths: string[]) => void,
    private readonly debounceMs = 250,
  ) {}

  start(): void {
    const watcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(this.workspacePath, "**/*"),
      false,
      true,
      false,
    );
    this.disposables.push(
      watcher.onDidCreate((uri) => this.queue(uri)),
      watcher.onDidDelete((uri) => this.queue(uri)),
      watcher,
    );
  }

  private queue(uri: vscode.Uri): void {
    if (/\.(md|markdown)$/i.test(uri.fsPath)) return;
    const rel = path
      .relative(this.workspacePath, uri.fsPath)
      .split(path.sep)
      .join("/");
    if (!rel || rel.startsWith("..")) return;
    this.pending.add(rel);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      const batch = [...this.pending];
      this.pending.clear();
      this.onBatch(batch);
    }, this.debounceMs);
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.pending.clear();
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
  }
}
