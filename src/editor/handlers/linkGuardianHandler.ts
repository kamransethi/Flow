/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * linkGuardianHandler — host-side handler for the Link Guardian delete-impact
 * dialog's "Open all in tabs" action. Opens each affected file as its own
 * persistent editor tab (not a single reused preview tab).
 */

import * as vscode from "vscode";
import { MessageType } from "../../shared/messageTypes";
import type { MessageRouter, HandlerContext } from "../messageRouter";
import { openFileAtLocation } from "../../core/openFileAtLocation";

export function registerLinkGuardianHandlers(router: MessageRouter): void {
  router.register(MessageType.OPEN_FILES_IN_TABS, handleOpenFilesInTabs);
  router.register(MessageType.JUMP_TO_FILE_LOCATION, handleJumpToFileLocation);
}

async function handleOpenFilesInTabs(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const { paths } = message as unknown as { paths: string[] };
  const docUri =
    ctx.document?.uri ?? vscode.window.activeTextEditor?.document.uri;
  const workspaceFolder = docUri && vscode.workspace.getWorkspaceFolder(docUri);
  if (!workspaceFolder) return;
  for (const relPath of paths) {
    const uri = vscode.Uri.joinPath(workspaceFolder.uri, relPath);
    await vscode.window.showTextDocument(uri, { preview: false });
  }
}

/**
 * Opens the given file (relative to the active document's workspace folder)
 * and reveals the given 1-based line number — used by the "Broken Links"
 * dialog to jump to a specific broken link.
 */
async function handleJumpToFileLocation(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const { path: relPath, lineNumber } = message as unknown as {
    path: string;
    lineNumber: number;
  };
  const docUri =
    ctx.document?.uri ?? vscode.window.activeTextEditor?.document.uri;
  const workspaceFolder = docUri && vscode.workspace.getWorkspaceFolder(docUri);
  if (!workspaceFolder) return;
  await openFileAtLocation(workspaceFolder.uri.fsPath, relPath, lineNumber);
}

// HostPlugin manifest — delegates to the register function above.
import type { HostPlugin } from "../hostPlugin";
export const plugin: HostPlugin = {
  register(router) {
    registerLinkGuardianHandlers(router);
  },
};
