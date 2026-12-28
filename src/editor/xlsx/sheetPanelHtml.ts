/** Webview HTML for the Flow Sheets panel (ephemeral generated worksheet). */
import * as vscode from "vscode";
import { distAssetUri, getNonce, webviewHtml } from "../webviewShell";
import { flowBodyThemeAttr, flowHtmlAttrs } from "../../shared/flowThemeHtml";

export interface SheetPanelInit {
  title: string;
  theme: string;
  fontCode?: string;
}

export function buildSheetPanelHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  init: SheetPanelInit,
  preset: unknown = "flow",
): string {
  const wasmUri = distAssetUri(webview, extensionUri, "ironcalc_bg.wasm");
  const nonce = getNonce();
  const cspSource = webview.cspSource;

  return webviewHtml({
    webview,
    title: init.title,
    extensionUri,
    assets: ["webview.css", "sheet-panel.css", "sheet-panel.js"],
    init: [
      { global: "FLOW_WASM_URI", data: wasmUri },
      { global: "FLOW_SHEETS_INIT", data: init },
    ],
    htmlAttrs: flowHtmlAttrs(init.theme, preset),
    bodyAttrs: flowBodyThemeAttr(init.theme, preset),
    nonce,
    csp: {
      styles: ["'unsafe-inline'"],
      scripts: [cspSource, "'wasm-unsafe-eval'"],
      workers: ["blob:"],
      fonts: [],
      images: ["data:", "blob:"],
      connect: [],
      formAction: "'none'",
    },
    body: `  <div id="root"></div>`,
  });
}
