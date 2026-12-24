/**
 * Typed host -> webview send, the host-side twin of `postTypedMessage`
 * (src/shared/messageTypes.ts). The key must be in `HostToWebviewPayloadMap`
 * and the payload must match it, so a wrong key or payload is a compile
 * error. A raw `.postMessage(` outside the typed helpers is a `lint:arch`
 * `raw-post-message` violation (ADR 0012). `src/editor/messageRouter.ts`
 * re-exports it for its existing importers; it lives in `src/core/` so
 * services and features need no editor-layer import.
 *
 *   await postToWebview(panel.webview, MessageType.PDF_PANEL_ERROR, { message });
 */

import type {
  HostToWebviewMessage,
  HostToWebviewPayloadMap,
} from "../shared/messageTypes";

/** The slice of `vscode.Webview` the helper needs (keeps tests vscode-free). */
export interface WebviewMessageTarget {
  postMessage(message: unknown): Thenable<boolean>;
}

/**
 * Posts `{ type, ...payload }` and resolves to `postMessage`'s result
 * (`false` when the webview is gone). `type` is written last so a payload
 * field can never override it.
 */
export function postToWebview<T extends keyof HostToWebviewPayloadMap>(
  webview: WebviewMessageTarget,
  type: T,
  payload: HostToWebviewPayloadMap[T],
): Thenable<boolean> {
  const message = { ...payload, type } as HostToWebviewMessage;
  return webview.postMessage(message);
}
