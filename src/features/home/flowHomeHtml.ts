/**
 * flowHomeHtml.ts: HTML shell of the Flow Home sidebar view (spec 160). No
 * remote origins: scripts, styles and fonts come only from `dist/`; the one
 * inline script (the init object) carries a nonce.
 */

import * as vscode from "vscode";
import {
  flowBodyThemeAttr,
  flowHtmlAttrs,
  themeSourceAttr,
  toFlowThemeMode,
  toThemeSource,
  type FlowThemeMode,
  type ThemeSource,
} from "../../shared/flowThemeHtml";
import type { HomeSectionId } from "../../shared/payloads/homePayloads";
import { getNonce, webviewHtml } from "../../editor/webviewShell";

export interface FlowHomeInit {
  theme: FlowThemeMode;
  /** "vscode": follow the VS Code color theme; "flow": use `theme`. */
  source: ThemeSource;
  /** Section to scroll to on first paint (legacy tab migration/commands). */
  section: HomeSectionId;
}

export function buildFlowHomeHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  theme: unknown,
  initialSection: HomeSectionId,
  source: ThemeSource = "vscode",
  preset: unknown = "flow",
): string {
  const nonce = getNonce();
  const csp = webview.cspSource;
  const init: FlowHomeInit = {
    theme: toFlowThemeMode(theme),
    source: toThemeSource(source),
    section: initialSection,
  };

  return webviewHtml({
    webview,
    title: "Flow Home",
    extensionUri,
    assets: ["home-panel.css", "home-panel.js"],
    init: { global: "FLOW_HOME_INIT", data: init },
    htmlAttrs: `${flowHtmlAttrs(theme, preset)}${themeSourceAttr(source)}`,
    bodyAttrs: `${flowBodyThemeAttr(theme, preset)}${themeSourceAttr(source)}`,
    nonce,
    csp: {
      styles: ["'unsafe-inline'"],
      scripts: [csp],
      images: ["data:"],
      fonts: [],
      formAction: "'none'",
    },
    body: `  <div id="root"></div>`,
  });
}
