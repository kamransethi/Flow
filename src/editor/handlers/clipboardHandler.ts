/**
 * CLIPBOARD_READ: the webview cannot read the OS clipboard (`execCommand("paste")`
 * is a no-op there), so the context-menu Paste asks the host instead.
 */

import * as vscode from "vscode";
import { logError } from "../../core/logger";
import { MessageType } from "../../shared/messageTypes";
import type { HostPlugin } from "../hostPlugin";
import type { HandlerContext } from "../messageRouter";

async function handleClipboardRead(
  message: { requestId?: string },
  ctx: HandlerContext,
): Promise<void> {
  const requestId = message.requestId;
  try {
    const text = await vscode.env.clipboard.readText();
    void ctx.webview.postMessage({
      type: MessageType.CLIPBOARD_TEXT,
      text,
      ...(requestId !== undefined ? { requestId } : {}),
    });
  } catch (err) {
    logError(
      "clipboard",
      `Clipboard read failed: ${err instanceof Error ? err.message : String(err)}`,
      { toast: false },
    );
    void ctx.webview.postMessage({
      type: MessageType.SHOW_ERROR,
      message: "Could not read the clipboard.",
    });
  }
}

export const plugin: HostPlugin = {
  register(router, _ctx) {
    router.register(MessageType.CLIPBOARD_READ, handleClipboardRead);
  },
};
