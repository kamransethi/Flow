import * as vscode from "vscode";
import { getExtensionConfig, SECTION } from "../../config/extensionConfig";
import type { FeatureActivator } from "../../core/featureActivator";
import { broadcastFlowTheme } from "../../services/flowThemeBroadcaster";

/** Pushes the effective Flow mode and preset to every open webview when they change. */
export const flowThemeActivator: FeatureActivator = {
  id: "flowTheme",
  activate: ({ subscribe }) => {
    subscribe(
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (
          e.affectsConfiguration(`${SECTION}.theme`) ||
          e.affectsConfiguration(`${SECTION}.themeOverride`) ||
          e.affectsConfiguration(`${SECTION}.themePreset`)
        ) {
          const config = getExtensionConfig();
          broadcastFlowTheme(config.theme, config.themePreset);
        }
      }),
    );
  },
};
