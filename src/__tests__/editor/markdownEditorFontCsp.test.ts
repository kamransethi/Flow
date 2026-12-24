/**
 * Regression: drawing previews in a note rendered in Times New Roman.
 * Excalidraw's exportToSvg inlines its fonts as `@font-face { src:
 * url(data:font/woff2;base64,…) }` and names no generic fallback, so a
 * font-src without `data:` drops the text to the browser's default serif.
 *
 * Spec 177 characterization: the full CSP directive set and the shared nonce
 * on every script tag.
 */
import * as vscode from "vscode";
import { MarkdownEditorProvider } from "../../editor/MarkdownEditorProvider";
import { cspNonce, normalizeCsp, parseCsp, rawCsp } from "../helpers/csp";

function editorHtml(): string {
  const context = {
    extensionUri: { fsPath: "/extension", path: "/extension" },
    subscriptions: [],
  } as unknown as vscode.ExtensionContext;
  const provider = new MarkdownEditorProvider(context);
  const webview = {
    cspSource: "vscode-webview:",
    asWebviewUri: jest.fn((uri: { path?: string }) => ({
      toString: () => `vscode-webview://${uri.path ?? ""}`,
    })),
  } as unknown as vscode.Webview;
  return (
    provider as unknown as { getHtmlForWebview(w: vscode.Webview): string }
  ).getHtmlForWebview(webview);
}

function editorCsp(): string {
  return rawCsp(editorHtml());
}

describe("MarkdownEditorProvider CSP — fonts", () => {
  it("allows the data: fonts that drawing SVG previews inline", () => {
    expect(editorCsp()).toMatch(/font-src vscode-webview: data:;/);
  });

  it("still allows no remote font origin", () => {
    expect(editorCsp()).not.toMatch(/font-src[^;]*https?:/);
  });
});

describe("MarkdownEditorProvider HTML — characterization (spec 177)", () => {
  it("ships the expected directive set", () => {
    expect(parseCsp(editorHtml())).toBe(
      normalizeCsp(
        "default-src 'none'; style-src vscode-webview: 'unsafe-inline'; " +
          "script-src 'nonce-<nonce>' 'wasm-unsafe-eval'; worker-src blob:; " +
          "connect-src vscode-webview:; font-src vscode-webview: data:; " +
          "img-src vscode-webview: https: data: blob:;",
      ),
    );
  });

  it("puts one nonce on the CSP and every script tag", () => {
    const html = editorHtml();
    const nonce = cspNonce(html);
    const tags = html.match(/<script\b[^>]*>/g) ?? [];
    expect(tags.length).toBeGreaterThanOrEqual(3);
    for (const tag of tags) expect(tag).toContain(`nonce="${nonce}"`);
  });
});
