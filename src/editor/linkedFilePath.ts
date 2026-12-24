import * as vscode from "vscode";
import * as path from "path";
import { resolveInsideWorkspace } from "../core/graph/writeTools";

/**
 * Resolves a webview-supplied linked-file path against the document's folder.
 * Returns undefined when the result (symlinks resolved) lies outside every
 * workspace folder and the document's own folder, so a crafted `../` or
 * absolute path can never read or write elsewhere on disk.
 */
export function resolveLinkedUri(
  docUri: vscode.Uri,
  filePath: string,
): vscode.Uri | undefined {
  const docDir = path.dirname(docUri.fsPath);
  const abs = path.resolve(docDir, filePath.replace(/^\.\//, ""));
  const roots = [
    docDir,
    ...(vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath),
  ];
  for (const root of roots) {
    try {
      resolveInsideWorkspace(root, abs);
      return vscode.Uri.file(abs);
    } catch {
      // try the next root
    }
  }
  return undefined;
}
