/**
 * Spec 121 contract C2: the editor HTML exposes the webview URI of the
 * generated dist/icons directory as window.flowIconAssetsBaseUri.
 */
import * as vscode from "vscode";
import { MarkdownEditorProvider } from "../../editor/MarkdownEditorProvider";
import { ICON_ASSET_DIR } from "../../shared/iconRef";

function uriPath(uri: unknown): string {
  const u = uri as { fsPath?: string; path?: string };
  return u.fsPath ?? u.path ?? String(uri);
}

describe("MarkdownEditorProvider webview HTML — icon assets", () => {
  it("injects flowIconAssetsBaseUri pointing at dist/icons", () => {
    const context = {
      extensionUri: { fsPath: "/extension", path: "/extension" },
      subscriptions: [],
    } as unknown as vscode.ExtensionContext;
    const provider = new MarkdownEditorProvider(context);
    const webview = {
      cspSource: "vscode-webview:",
      asWebviewUri: jest.fn((uri: unknown) => ({
        toString: () => `vscode-webview://${uriPath(uri)}`,
      })),
    } as unknown as vscode.Webview;

    const html = (
      provider as unknown as {
        getHtmlForWebview(w: vscode.Webview): string;
      }
    ).getHtmlForWebview(webview);

    const match = /window\.flowIconAssetsBaseUri = ("[^"]*");/.exec(html);
    expect(match).not.toBeNull();
    const value: string = JSON.parse(match?.[1] ?? '""');
    expect(value.startsWith("vscode-webview://")).toBe(true);
    expect(value.replace(/\\/g, "/")).toMatch(
      new RegExp(`/dist/${ICON_ASSET_DIR}$`),
    );
  });
});
