import * as vscode from "vscode";
import { MarkdownEditorProvider } from "../../editor/MarkdownEditorProvider";

function htmlFor(text: string, version = "2026.12.2701"): string {
  const context = {
    extensionUri: { fsPath: "/extension", path: "/extension" },
    subscriptions: [],
    extension: { packageJSON: { version } },
  } as unknown as vscode.ExtensionContext;
  const provider = new MarkdownEditorProvider(context);
  const webview = {
    cspSource: "vscode-webview:",
    asWebviewUri: jest.fn((uri: { path?: string }) => ({
      toString: () => `vscode-webview://${uri.path ?? ""}`,
    })),
  } as unknown as vscode.Webview;
  return (
    provider as unknown as {
      getHtmlForWebview(w: vscode.Webview, text?: string): string;
    }
  ).getHtmlForWebview(webview, text);
}

function scriptSrcs(html: string): string[] {
  return [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]);
}

describe("Markdown editor lazy Mermaid + stable asset token (spec 235 P0)", () => {
  it("does not load mermaid.min.js for a plain note", () => {
    const html = htmlFor("# Plain\n\nNo diagrams here.\n");
    expect(scriptSrcs(html).some((src) => src.includes("mermaid.min.js"))).toBe(
      false,
    );
    expect(html).toContain("window.FLOW_MERMAID_URI");
  });

  it("loads mermaid.min.js for a mermaid fence or linked .mmd", () => {
    for (const text of [
      "```mermaid\ngraph TD\nA-->B\n```",
      "![Flow](media/flow.mmd)",
    ]) {
      const html = htmlFor(text);
      const mermaid = scriptSrcs(html).filter((src) =>
        src.includes("mermaid.min.js"),
      );
      expect(mermaid).toHaveLength(1);
      const nonce = /script-src 'nonce-([^']+)'/.exec(html)?.[1];
      expect(nonce).toBeTruthy();
      expect(html).toContain(
        `<script nonce="${nonce}" src="${mermaid[0]}"></script>`,
      );
    }
  });

  it("uses the same build-versioned token for webview.js and css across tabs", () => {
    const first = htmlFor("plain", "2026.12.2701");
    const second = htmlFor("plain", "2026.12.2701");
    const nextBuild = htmlFor("plain", "2026.12.2801");
    for (const html of [first, second]) {
      expect(html).toMatch(/webview\.js\?v=/);
      expect(html).toMatch(/webview\.css\?v=/);
      const token = /webview\.js\?v=([^"]+)/.exec(html)?.[1];
      expect(token).toBeTruthy();
      expect(html).toContain(`webview.css?v=${token}`);
    }
    const tokenA = /webview\.js\?v=([^"]+)/.exec(first)?.[1];
    const tokenB = /webview\.js\?v=([^"]+)/.exec(second)?.[1];
    const tokenNext = /webview\.js\?v=([^"]+)/.exec(nextBuild)?.[1];
    expect(tokenA).toBe(tokenB);
    expect(tokenNext).not.toBe(tokenA);
  });
});
