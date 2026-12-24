/**
 * Author: Flux Software
 *
 * Thin wrapper for file URL handler. Delegates to gitUtils.ts.
 */

import * as vscode from "vscode";
import { MessageType } from "../../shared/messageTypes";
import { type HandlerContext, type MessageRouter } from "../messageRouter";
import { getRepositoryFileUrl } from "../../features/gitUtils";

/** Register file URL handler with the router. */
export function registerFileUrlHandler(router: MessageRouter): void {
  router.register(MessageType.GET_FILE_URL, handleGetFileUrl);
}

/**
 * Message handler for GET_FILE_URL request
 */
async function handleGetFileUrl(
  message: {
    type: string;
    fileUri?: string;
    requestId?: string;
    [key: string]: unknown;
  },
  ctx: HandlerContext,
): Promise<void> {
  const { document, webview } = ctx;
  const fileUri = message.fileUri
    ? vscode.Uri.parse(message.fileUri)
    : document.uri;
  const requestId = message.requestId;

  if (fileUri.scheme !== "file") {
    webview.postMessage({
      type: MessageType.FILE_URL_READY,
      url: undefined,
      error: "File is not saved on disk",
      requestId,
    });
    return;
  }

  const workspaceFolder = vscode.workspace.getWorkspaceFolder(fileUri);
  const url = await getRepositoryFileUrl(fileUri, workspaceFolder);
  webview.postMessage({
    type: MessageType.FILE_URL_READY,
    url: url ?? undefined,
    error: url
      ? undefined
      : "Unable to generate file URL. File may not be in a git repository.",
    requestId,
  });
}

// HostPlugin manifest — delegates to the existing register function above.
import type { HostPlugin } from "../hostPlugin";
export const plugin: HostPlugin = {
  register(router, _ctx) {
    registerFileUrlHandler(router);
  },
};
