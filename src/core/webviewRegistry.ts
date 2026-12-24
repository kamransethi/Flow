/**
 * Tracks every open editor webview so the host can broadcast to all of them
 * (update-state changes, for example).
 */

import type * as vscode from "vscode";

const openWebviews = new Set<vscode.Webview>();

/** Register a webview to receive broadcast messages. */
export function registerWebview(webview: vscode.Webview): void {
  openWebviews.add(webview);
  webview.onDidReceiveMessage(() => {
    // No-op: just tracking that this webview is active
  });
}

/** Unregister a webview when it's disposed. */
export function unregisterWebview(webview: vscode.Webview): void {
  openWebviews.delete(webview);
}

/** Broadcast a message to all open webviews. */
export function broadcastToWebviews(message: unknown): void {
  for (const webview of openWebviews) {
    try {
      webview.postMessage(message);
    } catch {
      // Webview may be disposed; silently ignore
    }
  }
}
