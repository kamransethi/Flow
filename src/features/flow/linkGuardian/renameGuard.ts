/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * renameGuard — feeds Explorer file/folder rename events
 * (`vscode.workspace.onDidRenameFiles`) into the Link Integrity Pipeline
 * (spec 202). The pipeline deduplicates moves with the watcher correlator and
 * `document:renamed`, plans with the existing rename engine and auto-applies
 * according to the apply matrix — no prompt.
 */

import * as vscode from "vscode";
import type { PipelineMoveInput } from "./linkIntegrityPipeline";

export function registerRenameGuard(
  context: vscode.ExtensionContext,
  submitMoves: (moves: PipelineMoveInput[]) => Promise<void>,
): void {
  const disposable = vscode.workspace.onDidRenameFiles((event) => {
    const moves: PipelineMoveInput[] = [];
    for (const { oldUri, newUri } of event.files) {
      const workspaceFolder =
        vscode.workspace.getWorkspaceFolder(newUri) ??
        vscode.workspace.getWorkspaceFolder(oldUri);
      if (!workspaceFolder) continue;
      moves.push({
        workspacePath: workspaceFolder.uri.fsPath,
        oldFsPath: oldUri.fsPath,
        newFsPath: newUri.fsPath,
        source: "explorer",
      });
    }
    if (moves.length > 0) void submitMoves(moves);
  });
  context.subscriptions.push(disposable);
}
