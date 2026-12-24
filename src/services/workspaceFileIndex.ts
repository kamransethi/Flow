/**
 * Cached list of every workspace file, for the file link pickers (spec 173).
 *
 * `findFiles("**\/*", null)` runs once, lazily, on the first query. A
 * FileSystemWatcher keeps the list current on create and delete, so a query
 * never touches the file system. Entries are workspace-relative with `/`
 * separators; a file in a second workspace root is `//<rootName>/<rel>`.
 */

import * as vscode from "vscode";

type Folder = vscode.WorkspaceFolder;

function normalize(p: string): string {
  return p.replace(/\\/g, "/");
}

function folderPath(folder: Folder): string {
  return normalize(folder.uri.fsPath).replace(/\/+$/, "");
}

export class WorkspaceFileIndex implements vscode.Disposable {
  private files = new Set<string>();
  private loading: Promise<void> | undefined;
  private loaded = false;
  private readonly disposables: vscode.Disposable[] = [];

  /** All indexed paths. Loads the index on first call. */
  async getFiles(): Promise<string[]> {
    await this.ensureLoaded();
    return [...this.files];
  }

  /** Index path for an absolute file path, or undefined when outside. */
  toIndexPath(fsPath: string): string | undefined {
    const folders = vscode.workspace.workspaceFolders ?? [];
    const abs = normalize(fsPath);
    for (let i = 0; i < folders.length; i++) {
      const base = folderPath(folders[i]);
      if (abs.startsWith(`${base}/`)) {
        const rel = abs.slice(base.length + 1);
        return i === 0 ? rel : `//${folders[i].name}/${rel}`;
      }
    }
    return undefined;
  }

  /** Absolute file path for an index path, or undefined when unknown. */
  toFsPath(indexPath: string): string | undefined {
    const folders = vscode.workspace.workspaceFolders ?? [];
    if (folders.length === 0) return undefined;
    if (indexPath.startsWith("//")) {
      const slash = indexPath.indexOf("/", 2);
      if (slash < 0) return undefined;
      const name = indexPath.slice(2, slash);
      const folder = folders.find((f) => f.name === name);
      return folder
        ? `${folderPath(folder)}/${indexPath.slice(slash + 1)}`
        : undefined;
    }
    return `${folderPath(folders[0])}/${indexPath}`;
  }

  dispose(): void {
    for (const d of this.disposables.splice(0)) d.dispose();
    this.files.clear();
    this.loaded = false;
    this.loading = undefined;
  }

  private ensureLoaded(): Promise<void> {
    if (this.loaded) return Promise.resolve();
    this.loading ??= this.load();
    return this.loading;
  }

  private async load(): Promise<void> {
    this.startWatching();
    try {
      const uris = await vscode.workspace.findFiles("**/*", null);
      const next = new Set<string>();
      for (const uri of uris) {
        const p = this.toIndexPath(uri.fsPath);
        if (p) next.add(p);
      }
      // Keep entries the watcher saw while the scan ran.
      for (const p of this.files) next.add(p);
      this.files = next;
      this.loaded = true;
    } finally {
      this.loading = undefined;
    }
  }

  private startWatching(): void {
    if (this.disposables.length > 0) return;
    const watcher = vscode.workspace.createFileSystemWatcher("**/*");
    this.disposables.push(
      watcher,
      watcher.onDidCreate((uri) => void this.onCreate(uri)),
      watcher.onDidDelete((uri) => this.onDelete(uri)),
      vscode.workspace.onDidChangeWorkspaceFolders(() => this.reset()),
    );
  }

  /** Workspace roots changed: drop everything and rescan on next query. */
  private reset(): void {
    this.files.clear();
    this.loaded = false;
    this.loading = undefined;
  }

  private async onCreate(uri: vscode.Uri): Promise<void> {
    const p = this.toIndexPath(uri.fsPath);
    if (!p) return;
    let isDir: boolean;
    try {
      const stat = await vscode.workspace.fs.stat(uri);
      isDir = (stat.type & vscode.FileType.Directory) !== 0;
    } catch {
      return; // already gone
    }
    if (!isDir) {
      this.files.add(p);
      return;
    }
    const folder = vscode.workspace.getWorkspaceFolder(uri);
    if (!folder) return;
    const rel = normalize(uri.fsPath).slice(folderPath(folder).length + 1);
    const children = await vscode.workspace.findFiles(
      new vscode.RelativePattern(folder, `${rel}/**`),
      null,
    );
    for (const child of children) {
      const cp = this.toIndexPath(child.fsPath);
      if (cp) this.files.add(cp);
    }
  }

  private onDelete(uri: vscode.Uri): void {
    const p = this.toIndexPath(uri.fsPath);
    if (!p) return;
    this.files.delete(p);
    // A deleted folder takes its files with it.
    const prefix = `${p}/`;
    for (const f of this.files) {
      if (f.startsWith(prefix)) this.files.delete(f);
    }
  }
}

let shared: WorkspaceFileIndex | undefined;

/** Process-wide index shared by every picker. */
export function getWorkspaceFileIndex(): WorkspaceFileIndex {
  shared ??= new WorkspaceFileIndex();
  return shared;
}

/** Test and shutdown hook. */
export function disposeWorkspaceFileIndex(): void {
  shared?.dispose();
  shared = undefined;
}
