/**
 * Shared HTML shell for preview-first diagram file editors (`flow.diagram`
 * and its legacy view-type aliases).
 */

import type * as vscode from "vscode";
import {
  flowBodyThemeAttr,
  flowHtmlAttrs,
  type FlowThemeMode,
} from "../shared/flowThemeHtml";
import { getNonce, webviewHtml } from "./webviewShell";

export interface DiagramFileEditorHtmlOptions {
  title: string;
  theme: FlowThemeMode;
  preset?: unknown;
  /** Dist assets after webview.css. */
  assets: string[];
  initGlobal: string;
  initData: unknown;
  bodyClass: string;
}

export function buildDiagramFileEditorHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  options: DiagramFileEditorHtmlOptions,
): string {
  const nonce = getNonce();
  const csp = webview.cspSource;
  return webviewHtml({
    webview,
    title: options.title,
    extensionUri,
    assets: ["webview.css", ...options.assets],
    init: { global: options.initGlobal, data: options.initData },
    htmlAttrs: flowHtmlAttrs(options.theme, options.preset ?? "flow"),
    bodyAttrs: flowBodyThemeAttr(options.theme, options.preset ?? "flow"),
    nonce,
    csp: {
      styles: ["'unsafe-inline'"],
      scripts: [csp],
      fonts: ["data:"],
      images: ["data:", "blob:"],
    },
    body: `  <div id="root" class="${options.bodyClass}"></div>`,
  });
}
