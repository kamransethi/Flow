/**
 * Settings Panel — Extension-side provider
 *
 * Opens a webview panel with the custom settings UI.
 * Handles settings reads/writes and interactive actions (connectivity check, browse).
 */

import { flowHtmlAttrs, flowBodyThemeAttr } from "../shared/flowThemeHtml";
import { openFlowPanel } from "./flowPanel";
import * as vscode from "vscode";
import { SECTION, getExtensionConfig } from "../config/extensionConfig";
import { SETTINGS_PANEL_KEYS } from "../config/settingsRegistryKeys";
import { setProgressPushCallback } from "../features/flow/index";
import { MessageType } from "../shared/messageTypes";
import {
  normalizeSettingsTarget,
  type SettingsTarget,
} from "../shared/settingsPages";
import {
  getGraphCallbacks,
  setSettingsPanelCallbacks,
  type GraphCallbacks,
  type IndexerCallbacks,
  type SettingsMessageHandlers,
} from "./settingsPanelState";
import {
  buildSettingsSnapshot,
  coreSettingsHandlers,
} from "./handlers/settings/coreSettingsHandler";
import { llmSettingsHandlers } from "./handlers/settings/llmSettingsHandler";
import { doctorSettingsHandlers } from "./handlers/settings/doctorSettingsHandler";
import { indexSettingsHandlers } from "./handlers/settings/indexSettingsHandler";
import { semanticSettingsHandlers } from "./handlers/settings/semanticSettingsHandler";
import { quickPromptsSettingsHandlers } from "./handlers/settings/quickPromptsSettingsHandler";
import { PRODUCT } from "../shared/productIdentity";
import { escapeAttr, getNonce, webviewHtml } from "./webviewShell";
import { webviewAssetVersion } from "./assetVersion";

export {
  setSettingsPanelCallbacks,
  type GraphCallbacks,
  type IndexerCallbacks,
};

const PANEL_ID = "flow.settingsPanel";

/**
 * All setting keys (without the flow. prefix) the Settings
 * webview panel may read/write.
 *
 * Spec 105 (webview-architecture-consolidation): derived from the single
 * `SETTINGS_REGISTRY_KEYS` source of truth in `src/config/settingsRegistry.ts`
 * instead of an independently hand-maintained array.
 */
export const SETTING_KEYS = SETTINGS_PANEL_KEYS;

let currentPanel: vscode.WebviewPanel | undefined;

/** Pushes fresh values after a burst of configuration changes (slider drags). */
const CONFIG_PUSH_DELAY_MS = 150;

export interface OpenSettingsPanelOptions extends SettingsTarget {
  indexer?: IndexerCallbacks;
  graph?: GraphCallbacks;
}

/**
 * Opens the standalone Settings tab, or reveals it and moves it to the
 * requested page and setting. With no target it opens on the page the user
 * last visited.
 */
export function openSettingsPanel(
  context: vscode.ExtensionContext,
  options?: OpenSettingsPanelOptions,
): void {
  setSettingsPanelCallbacks(options);
  const target = normalizeSettingsTarget(options);
  if (currentPanel) {
    currentPanel.reveal();
    void currentPanel.webview.postMessage(buildSettingsSnapshot());
    if (target.page || target.anchor) {
      currentPanel.webview.postMessage({
        type: MessageType.SETTINGS_NAVIGATE,
        ...target,
      });
    }
    return;
  }

  const panel = openFlowPanel(
    PANEL_ID,
    `${PRODUCT.shortName} settings`,
    vscode.ViewColumn.One,
    context.extensionUri,
    {
      chrome: false,
      links: false,
      retainContextWhenHidden: false,
      localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, "dist")],
      onMessage: (msg) =>
        handleSettingsMessage(
          msg as { type: string; [key: string]: unknown },
          panel,
          context,
        ),
    },
  );

  currentPanel = panel;

  panel.webview.html = getSettingsHtml(panel.webview, context, target);

  // Listeners live exactly as long as this panel — registering them into
  // context.subscriptions leaked one set per open/close cycle.
  let pushTimer: ReturnType<typeof setTimeout> | undefined;
  const panelDisposables: vscode.Disposable[] = [
    // Values changed in settings.json or the native editor must show here too.
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (!e.affectsConfiguration(SECTION)) return;
      clearTimeout(pushTimer);
      pushTimer = setTimeout(() => {
        void panel.webview.postMessage(buildSettingsSnapshot());
      }, CONFIG_PUSH_DELAY_MS);
    }),
  ];

  panel.onDidDispose(() => {
    clearTimeout(pushTimer);
    currentPanel = undefined;
    panelDisposables.forEach((d) => d.dispose());
    // Remove the push callback so we don't call into a dead panel
    setProgressPushCallback(() => {});
  });

  // Wire up live progress push: whenever the backend reports progress,
  // send the latest stats to the webview immediately.
  setProgressPushCallback(() => {
    const graphCallbacks = getGraphCallbacks();
    if (!currentPanel || !graphCallbacks) return;
    try {
      const stats = graphCallbacks.getStats();
      if (stats) {
        currentPanel.webview.postMessage({
          type: MessageType.SETTINGS_GRAPH_STATS_RESULT,
          ...stats,
        });
      }
    } catch {
      /* ignore */
    }
  });
}

function getSettingsHtml(
  webview: vscode.Webview,
  context: vscode.ExtensionContext,
  target: SettingsTarget,
): string {
  const nonce = getNonce();
  const { theme, themePreset } = getExtensionConfig();

  return webviewHtml({
    webview,
    title: `${PRODUCT.shortName} settings`,
    extensionUri: context.extensionUri,
    assets: ["settings.css", "settings.js"],
    assetVersion: webviewAssetVersion(context.extension?.packageJSON?.version),
    htmlAttrs: flowHtmlAttrs(theme, themePreset),
    bodyAttrs: flowBodyThemeAttr(theme, themePreset),
    nonce,
    csp: {
      styles: ["'unsafe-inline'"],
      scripts: [],
      connect: [],
      fonts: [],
    },
    body: `  <div id="settings-root"${rootTargetAttrs(target)}></div>`,
  });
}

/** Carries the deep link to the entry script (`data-page` / `data-anchor`). */
function rootTargetAttrs(target: SettingsTarget): string {
  const attrs: string[] = [];
  if (target.page) attrs.push(` data-page="${target.page}"`);
  if (target.anchor) attrs.push(` data-anchor="${escapeAttr(target.anchor)}"`);
  return attrs.join("");
}

/**
 * Every Settings-panel message type and its handler. The standalone
 * Settings tab and the in-editor overlay (settingsBridgeHandler, which
 * derives its forwarded types from these keys) both dispatch through it.
 */
export const SETTINGS_MESSAGE_HANDLERS: SettingsMessageHandlers = {
  ...coreSettingsHandlers,
  ...llmSettingsHandlers,
  ...doctorSettingsHandlers,
  ...indexSettingsHandlers,
  ...semanticSettingsHandlers,
  ...quickPromptsSettingsHandlers,
};

export async function handleSettingsMessage(
  msg: { type: string; [key: string]: unknown },
  panel: vscode.WebviewPanel,
  context?: vscode.ExtensionContext,
): Promise<void> {
  await SETTINGS_MESSAGE_HANDLERS[msg.type]?.(msg, panel, context);
}
