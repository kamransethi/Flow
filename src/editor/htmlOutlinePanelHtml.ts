/**
 * Webview HTML for the HTML outline editor (spec 158, ADR 0014).
 *
 * The preview is a `srcdoc` iframe, which inherits this policy, so it is
 * written for both the panel and the page it previews:
 *  - no remote origins (ADR 0014): images, fonts, media, styles and scripts
 *    come from `cspSource` (the extension and the file's folder) or data/blob;
 *  - scripts only with this page's nonce or from `cspSource`; the host gives
 *    the nonce to the page's inline and local scripts in the preview copy;
 *  - inline styles allowed, since pages carry their own `<style>` blocks.
 */
import * as vscode from "vscode";
import {
  flowBodyThemeAttr,
  flowHtmlAttrs,
  toFlowThemeMode,
} from "../shared/flowThemeHtml";
import { webviewHtml } from "./webviewShell";

export interface HtmlOutlinePanelInit {
  title: string;
  theme: string;
}

export function buildHtmlOutlinePanelHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  { nonce, title, theme }: { nonce: string; title: string; theme: string },
  preset: unknown = "flow",
): string {
  const cspSource = webview.cspSource;
  const init: HtmlOutlinePanelInit = { title, theme: toFlowThemeMode(theme) };

  return webviewHtml({
    webview,
    title,
    extensionUri,
    assets: ["webview.css", "html-outline-panel.css", "html-outline-panel.js"],
    init: { global: "FLOW_HTML_OUTLINE_INIT", data: init },
    htmlAttrs: flowHtmlAttrs(theme, preset),
    bodyAttrs: flowBodyThemeAttr(theme, preset),
    nonce,
    csp: {
      styles: ["'unsafe-inline'"],
      scripts: [cspSource],
      images: ["data:", "blob:"],
      media: ["data:", "blob:"],
      fonts: ["data:"],
      connect: [],
      formAction: "'none'",
    },
    body: `  <div id="root"></div>`,
  });
}
