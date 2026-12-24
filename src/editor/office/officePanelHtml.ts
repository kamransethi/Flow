/**
 * Webview HTML for the Office Open XML viewer custom editor (spec 180).
 *
 * Security posture (same basis as the PDF viewer, ADR 0014):
 *  - no remote origins: scripts, workers, images and fetches come only from
 *    the extension's own `dist/`;
 *  - `'wasm-unsafe-eval'` for the Rust parser WASM; plain `unsafe-eval` stays
 *    blocked;
 *  - `worker-src blob:` because the parser worker is started from a Blob URL
 *    built inside the library.
 */

import * as vscode from "vscode";
import { distAssetUri, getNonce, webviewHtml } from "../webviewShell";
import {
  flowBodyThemeAttr,
  flowHtmlAttrs,
  toFlowThemeMode,
} from "../../shared/flowThemeHtml";

export interface OfficePanelInit {
  docxWasmUrl: string;
  pptxWasmUrl: string;
  /** Relative path shown next to the panel title. */
  title: string;
  theme: string;
}

export function buildOfficePanelHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  title: string,
  theme: string,
  preset: unknown = "flow",
): string {
  const init: OfficePanelInit = {
    docxWasmUrl: distAssetUri(
      webview,
      extensionUri,
      "ooxml",
      "docx_parser_bg.wasm",
    ),
    pptxWasmUrl: distAssetUri(
      webview,
      extensionUri,
      "ooxml",
      "pptx_parser_bg.wasm",
    ),
    title,
    theme: toFlowThemeMode(theme),
  };

  const nonce = getNonce();
  const cspSource = webview.cspSource;

  return webviewHtml({
    webview,
    title,
    extensionUri,
    assets: ["webview.css", "office-panel.css", "office-panel.js"],
    init: { global: "FLOW_OFFICE_INIT", data: init },
    htmlAttrs: flowHtmlAttrs(theme, preset),
    bodyAttrs: flowBodyThemeAttr(theme, preset),
    nonce,
    csp: {
      styles: ["'unsafe-inline'"],
      scripts: [cspSource, "'wasm-unsafe-eval'"],
      workers: ["blob:"],
      images: ["data:", "blob:"],
      media: ["blob:"],
      fonts: [],
      // The parser worker fetches the page-created Blob URL for the WASM.
      connect: ["blob:"],
      formAction: "'none'",
    },
    body: `  <div id="root"></div>`,
  });
}
