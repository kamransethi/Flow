/**
 * Webview HTML for the PDF viewer custom editor.
 *
 * Security posture (see ADR 0014):
 *  - no remote origins at all: scripts, workers, fonts, images and fetches
 *    come only from the extension's own `dist/`;
 *  - `worker-src blob:` because the page fetches the worker script and starts
 *    it from a blob URL (see pdfWorker.ts);
 *  - `'wasm-unsafe-eval'` for pdf.js's JBIG2/OpenJPEG decoders. Plain
 *    `unsafe-eval` stays blocked, which also neutralises the CVE-2024-4367
 *    class of font-loader bugs.
 */

import * as vscode from "vscode";
import { distAssetUri, getNonce, webviewHtml } from "../webviewShell";
import {
  flowBodyThemeAttr,
  flowHtmlAttrs,
  toFlowThemeMode,
} from "../../shared/flowThemeHtml";

export interface PdfPanelInit {
  workerSrc: string;
  cMapUrl: string;
  standardFontDataUrl: string;
  wasmUrl: string;
  title: string;
  theme: string;
}

export function buildPdfPanelHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  title: string,
  theme: string,
  preset: unknown = "flow",
): string {
  // pdf.js concatenates file names onto these, so each needs a trailing slash.
  const dirUri = (...segments: string[]) =>
    `${distAssetUri(webview, extensionUri, ...segments)}/`;

  const init: PdfPanelInit = {
    workerSrc: distAssetUri(
      webview,
      extensionUri,
      "pdfjs",
      "pdf.worker.min.mjs",
    ),
    cMapUrl: dirUri("pdfjs", "cmaps"),
    standardFontDataUrl: dirUri("pdfjs", "standard_fonts"),
    wasmUrl: dirUri("pdfjs", "wasm"),
    title,
    theme: toFlowThemeMode(theme),
  };

  const nonce = getNonce();
  const cspSource = webview.cspSource;

  return webviewHtml({
    webview,
    title,
    extensionUri,
    assets: ["webview.css", "pdf-panel.css", "pdf-panel.js"],
    init: { global: "FLOW_PDF_INIT", data: init },
    htmlAttrs: flowHtmlAttrs(theme, preset),
    bodyAttrs: flowBodyThemeAttr(theme, preset),
    nonce,
    csp: {
      styles: ["'unsafe-inline'"],
      scripts: [cspSource, "'wasm-unsafe-eval'"],
      workers: ["blob:"],
      images: ["data:", "blob:"],
      fonts: [],
      connect: [],
      formAction: "'none'",
    },
    body: `  <div id="root"></div>`,
  });
}
