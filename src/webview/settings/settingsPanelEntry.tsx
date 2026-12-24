/**
 * Settings Panel — React Entry Point
 *
 * Replaces the old imperative DOM-based settingsPanel.ts with a clean React implementation.
 * Mounts the SettingsPanel component into the DOM and handles messaging.
 */

// First import: fixes the cascade layer order before any component CSS loads.
import "../shared/layers.css";
import React from "react";
import { createRoot } from "react-dom/client";
import { SettingsPanel } from "../chrome/settings/SettingsPanel";
import {
  normalizeSettingsAnchor,
  normalizeSettingsPageId,
  parseSettingsTargetFromSearch,
  type SettingsTarget,
} from "../../shared/settingsPages";
import { initFlowTheme } from "../shared/flowTheme";
import "../shared/fonts.css";
import "./settingsPanel.generated.css";
import "../shared/codicons.css";

// VS Code API is acquired once, at module load, by ../utils/vscodeApi —
// SettingsPanel reads it from there. Calling acquireVsCodeApi() again here
// throws ("An instance of the VS Code API has already been acquired"),
// which aborts this entry script before React ever mounts.

/** The host writes the target onto the root; `?page=` serves the standalone harness. */
function readTarget(root: HTMLElement): SettingsTarget {
  const fromSearch = parseSettingsTargetFromSearch(window.location.search);
  return {
    page: normalizeSettingsPageId(root.dataset.page) ?? fromSearch.page,
    anchor: normalizeSettingsAnchor(root.dataset.anchor) ?? fromSearch.anchor,
  };
}

// Mount React app
document.addEventListener("DOMContentLoaded", () => {
  initFlowTheme(undefined);

  const root = document.getElementById("settings-root");
  if (root) {
    const reactRoot = createRoot(root);
    reactRoot.render(
      <React.StrictMode>
        <SettingsPanel
          onClose={() => window.close()}
          target={readTarget(root)}
        />
      </React.StrictMode>,
    );
  }
});
