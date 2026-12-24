/**
 * Webview HTML for the full-screen IronCalc spreadsheet panel.
 *
 * Shared by the two ways that panel is reached:
 *   - spreadsheetHandler.ts — a spreadsheet block in a markdown document
 *     asked for the full-screen editor (`standalone: false`, so the panel
 *     shows Save/Cancel and reports back to the document's webview).
 *   - xlsxCustomEditor.ts — the user opened a .xlsx/.csv/.tsv file directly from
 *     the Explorer (`standalone: true`: no Cancel, since there is no host
 *     document to return to; Save writes the file in place).
 */

import * as vscode from "vscode";
import { distAssetUri, getNonce, webviewHtml } from "../webviewShell";
import { flowBodyThemeAttr, flowHtmlAttrs } from "../../shared/flowThemeHtml";

export interface SpreadsheetPanelInit {
  /** CSV text for a .csv source; "" for .xlsx. */
  csv: string;
  meta: Record<string, unknown> | null;
  format: "csv" | "tsv" | "xlsx";
  /** Base64 IronCalc ic bytes for an .xlsx source; null for .csv. */
  icBase64: string | null;
  requestId: string;
  /** True when the panel edits a file directly rather than a block's sidecar. */
  standalone: boolean;
  /** Title shown in the panel's own toolbar. */
  title: string;
  /** Why the file could not be read; renders the shared error state. */
  error?: string;
}

export function buildSpreadsheetPanelHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  init: SpreadsheetPanelInit,
  theme: string,
  fontCode: string,
  preset: unknown = "flow",
): string {
  const wasmUri = distAssetUri(webview, extensionUri, "ironcalc_bg.wasm");
  const nonce = getNonce();
  const cspSource = webview.cspSource;

  return webviewHtml({
    webview,
    title: init.title,
    extensionUri,
    assets: ["webview.css", "spreadsheet-panel.css", "spreadsheet-panel.js"],
    init: [
      { global: "FLOW_WASM_URI", data: wasmUri },
      { global: "FLOW_SHEET_INIT", data: { ...init, theme, fontCode } },
    ],
    htmlAttrs: flowHtmlAttrs(theme, preset),
    bodyAttrs: flowBodyThemeAttr(theme, preset),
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

/** Shared-chrome error page for a standalone file that could not be read. */
export function buildSpreadsheetErrorHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  message: string,
  theme: string,
  fontCode: string,
  preset: unknown = "flow",
): string {
  return buildSpreadsheetPanelHtml(
    webview,
    extensionUri,
    {
      csv: "",
      meta: null,
      format: "csv",
      icBase64: null,
      requestId: "error",
      standalone: true,
      title: "Spreadsheet",
      error: message,
    },
    theme,
    fontCode,
    preset,
  );
}
