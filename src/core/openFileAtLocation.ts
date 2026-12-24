import * as vscode from "vscode";

/**
 * Open a workspace-relative file in a (non-preview) editor and select and
 * centre the given 1-based line, clamped to the document. Shared by the
 * Link Guardian dialogs, the Broken Links command and the graph panel —
 * each previously carried its own identical copy.
 */
export async function openFileAtLocation(
  workspacePath: string,
  relPath: string,
  lineNumber: number,
): Promise<void> {
  const uri = vscode.Uri.joinPath(vscode.Uri.file(workspacePath), relPath);
  const editor = await vscode.window.showTextDocument(uri, { preview: false });
  const line = Math.max(0, lineNumber - 1);
  const range = editor.document.lineAt(
    Math.min(line, editor.document.lineCount - 1),
  ).range;
  editor.selection = new vscode.Selection(range.start, range.end);
  editor.revealRange(range, vscode.TextEditorRevealType.InCenter);
}
