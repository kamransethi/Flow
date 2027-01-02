/** Shared TextDocument replace/save path for Flow text-backed diagram editors. */
import * as vscode from "vscode";

export function replaceDocumentText(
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

export async function saveDocumentText(
  document: vscode.TextDocument,
  text: string,
): Promise<void> {
  if (document.getText() !== text) {
    const applied = await replaceDocumentText(document, text);
    if (!applied) throw new Error("The editor rejected the change.");
  }
  const save = document.save;
  if (typeof save === "function") {
    await save.call(document);
    return;
  }
  // Test doubles without a save() still exercise the write path.
  await vscode.workspace.fs.writeFile(
    document.uri,
    new TextEncoder().encode(text),
  );
}
