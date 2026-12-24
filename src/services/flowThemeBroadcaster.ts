/**
 * Registry of live Flow webviews, so one `theme` or `themePreset` setting
 * change reaches every open editor and panel. The knowledge-graph panel stays
 * locked to dark mode while following preset colors, and remains registered
 * for shared status-bar and theme broadcasts.
 */

import type * as vscode from "vscode";
import { logWarn } from "../core/logger";
import { MessageType } from "../shared/messageTypes";
import { toFlowThemeMode, type FlowThemeMode } from "../shared/flowThemeHtml";
import {
  toFlowThemePreset,
  type FlowThemePresetId,
} from "../shared/flowThemePresets";

const webviews = new Set<vscode.Webview>();

/** Add a webview; dispose the result (or the webview's panel) to remove it. */
export function registerFlowWebview(
  webview: vscode.Webview,
): vscode.Disposable {
  webviews.add(webview);
  return {
    dispose: () => {
      webviews.delete(webview);
    },
  };
}

/** Register a panel's webview and drop it when the panel is disposed. */
export function registerFlowPanel(panel: {
  webview: vscode.Webview;
  onDidDispose: vscode.WebviewPanel["onDidDispose"];
}): void {
  const registration = registerFlowWebview(panel.webview);
  panel.onDidDispose(() => registration.dispose());
}

export function broadcastFlowTheme(
  theme: FlowThemeMode,
  preset: FlowThemePresetId = "flow",
): void {
  broadcastToFlowWebviews({
    type: MessageType.FLOW_THEME_UPDATE,
    theme: toFlowThemeMode(theme),
    preset: toFlowThemePreset(preset),
  });
}

/** Send one plain message to every registered Flow webview (theme, status…). */
export function broadcastToFlowWebviews(message: unknown): void {
  for (const webview of [...webviews]) {
    try {
      void Promise.resolve(webview.postMessage(message)).catch((err) =>
        dropWebview(webview, err),
      );
    } catch (err) {
      dropWebview(webview, err);
    }
  }
}

function dropWebview(webview: vscode.Webview, err: unknown): void {
  webviews.delete(webview);
  logWarn(
    "[Flow][Theme]",
    `Flow theme broadcast skipped a webview: ${err instanceof Error ? err.message : String(err)}`,
  );
}

export function flowWebviewCount(): number {
  return webviews.size;
}
