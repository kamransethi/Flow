/**
 * skillsLibraryHtml.ts — HTML shell of the Skills Library panel (spec 157).
 * No remote origins: scripts, styles and fonts come only from `dist/`; the
 * one inline script (the init object) carries a nonce.
 */

import * as vscode from "vscode";
import {
  flowBodyThemeAttr,
  flowHtmlAttrs,
  toFlowThemeMode,
  type FlowThemeMode,
} from "../shared/flowThemeHtml";
import { getNonce, webviewHtml } from "../editor/webviewShell";

export interface SkillsPanelInit {
  theme: FlowThemeMode;
}

export function buildSkillsLibraryHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  theme: unknown,
  preset: unknown = "flow",
): string {
  const nonce = getNonce();
  const csp = webview.cspSource;
  const init: SkillsPanelInit = { theme: toFlowThemeMode(theme) };

  return webviewHtml({
    webview,
    title: "Skills Library",
    extensionUri,
    assets: ["skills-panel.css", "skills-panel.js"],
    init: { global: "FLOW_SKILLS_INIT", data: init },
    htmlAttrs: flowHtmlAttrs(theme, preset),
    bodyAttrs: flowBodyThemeAttr(theme, preset),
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
