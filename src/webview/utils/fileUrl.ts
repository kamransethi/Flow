/**
 * Request/response helper for GET_FILE_URL / FILE_URL_READY.
 *
 * The webview's central message dispatcher (core/messageHandler.ts) is
 * intentionally stateless; this module owns the one piece of state needed to
 * correlate a FILE_URL_READY reply with whichever caller asked for it — the
 * "Copy File URL" toolbar button, or any other feature that wants the
 * current file's shareable repo URL (e.g. appending it to an issue
 * description). Multiple concurrent callers are distinguished by requestId.
 */

import { MessageType } from "../../shared/messageTypes";
import type { VsCodeApi } from "./vscodeApi";

export interface FileUrlResult {
  url?: string;
  error?: string;
}

const pending = new Map<string, (result: FileUrlResult) => void>();
let counter = 0;

/** Ask the extension host for the current file's shareable repo (e.g. GitHub) URL. */
export function requestFileUrl(
  vscode: VsCodeApi,
  fileUri?: string,
): Promise<FileUrlResult> {
  return new Promise((resolve) => {
    if (!vscode) {
      resolve({ error: "VS Code API not available" });
      return;
    }
    const requestId = `file-url-${Date.now()}-${++counter}`;
    pending.set(requestId, resolve);
    vscode.postMessage({
      type: MessageType.GET_FILE_URL,
      fileUri,
      requestId,
    });
  });
}

/**
 * Copy the current file's repo URL to the clipboard and open it in the system
 * browser (the "Copy file URL" button's long-press action).
 */
export async function copyAndOpenFileUrl(vscode: VsCodeApi): Promise<void> {
  const { url, error } = await requestFileUrl(vscode);
  if (!vscode) return;
  if (error || !url) {
    vscode.postMessage({
      type: MessageType.SHOW_ERROR,
      message: `Failed to copy file URL: ${error ?? "no URL available"}`,
    });
    return;
  }
  const { copyToClipboard } = await import("./clipboardUtils");
  if (await copyToClipboard(url)) {
    vscode.postMessage({
      type: MessageType.SHOW_STATUS,
      message: "$(check) File URL copied and opened in browser",
    });
  } else {
    vscode.postMessage({
      type: MessageType.SHOW_ERROR,
      message: "Failed to copy to clipboard",
    });
  }
  vscode.postMessage({ type: MessageType.OPEN_EXTERNAL_LINK, url });
}

/**
 * Called by messageHandler.ts on FILE_URL_READY. Returns true when a pending
 * `requestFileUrl()` call consumed the message — the caller must not fall
 * through to the legacy clipboard-copy behaviour in that case.
 */
export function resolveFileUrlRequest(message: {
  requestId?: string;
  url?: string;
  error?: string;
}): boolean {
  const requestId = message.requestId;
  if (!requestId || !pending.has(requestId)) return false;
  const resolve = pending.get(requestId)!;
  pending.delete(requestId);
  resolve({ url: message.url, error: message.error });
  return true;
}
