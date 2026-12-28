/**
 * Spec 177 characterization of the Settings panel webview HTML: CSP
 * directives, shared nonce on scripts, and document structure.
 */
import * as vscode from "vscode";
import { makeMockPanel } from "../../__mocks__/vscode";
import { openSettingsPanel } from "../../editor/SettingsPanel";
import { cspNonce, normalizeCsp, parseCsp } from "../helpers/csp";

function makeDisposablePanel() {
  const panel = makeMockPanel();
  const onDispose: Array<() => void> = [];
  return Object.assign(panel, {
    onDidDispose: jest.fn((cb: () => void) => {
      onDispose.push(cb);
      return { dispose: jest.fn() };
    }),
    close: () => onDispose.forEach((cb) => cb()),
  });
}

function settingsHtml(): string {
  const context = {
    subscriptions: [],
    extensionUri: vscode.Uri.file("/ext"),
  } as unknown as vscode.ExtensionContext;
  const panel = makeDisposablePanel();
  (vscode.window.createWebviewPanel as jest.Mock).mockReturnValueOnce(panel);
  openSettingsPanel(context);
  const html = panel.webview.html;
  panel.close();
  return html;
}

describe("SettingsPanel HTML — characterization (spec 177)", () => {
  it("ships the expected directive set", () => {
    expect(parseCsp(settingsHtml())).toBe(
      normalizeCsp(
        "default-src 'none'; style-src vscode-webview: 'unsafe-inline'; " +
          "script-src 'nonce-<nonce>'; connect-src vscode-webview:; " +
          "font-src vscode-webview:;",
      ),
    );
  });

  it("versions assets with the build token, not Date.now()", () => {
    const html = settingsHtml();
    expect(html).toMatch(/settings\.js\?v=/);
    expect(html).not.toMatch(/settings\.js\?v=\d{13}/);
  });

  it("puts one nonce on the CSP and the script tag", () => {
    const html = settingsHtml();
    const nonce = cspNonce(html);
    expect(html).toContain(`<script nonce="${nonce}" src=`);
    for (const tag of html.match(/<script\b[^>]*>/g) ?? []) {
      expect(tag).toContain(`nonce="${nonce}"`);
    }
  });
});
