import { buildFlowHomeHtml } from "../../../features/home/flowHomeHtml";
import { cspNonce, normalizeCsp, parseCsp } from "../../helpers/csp";

const webview = {
  cspSource: "vscode-resource:",
  asWebviewUri: (uri: { path?: string; fsPath?: string }) => ({
    toString: () => `vscode-resource:${uri.path ?? uri.fsPath ?? ""}`,
  }),
};
const extensionUri = { path: "/ext", fsPath: "/ext" };

function build(theme: string, source?: "vscode" | "flow"): string {
  return buildFlowHomeHtml(
    webview as never,
    extensionUri as never,
    theme,
    "note",
    source,
  );
}

describe("buildFlowHomeHtml theme source", () => {
  it("follows VS Code by default: marks html and body and reports the source", () => {
    const html = build("dark");
    expect(html).toContain('data-theme-source="vscode"');
    expect(html.match(/data-theme-source="vscode"/g)).toHaveLength(2);
    expect(html).toContain('"source":"vscode"');
  });

  it("uses the Flow theme without the vscode marker when the source is flow", () => {
    const html = build("dark", "flow");
    expect(html).not.toContain("data-theme-source");
    expect(html).toContain('data-theme="dark"');
    expect(html).toContain('"source":"flow"');
  });
});

describe("buildFlowHomeHtml — characterization (spec 177)", () => {
  it("ships the expected directive set", () => {
    expect(parseCsp(build("dark"))).toBe(
      normalizeCsp(
        "default-src 'none'; style-src 'unsafe-inline' vscode-resource:; " +
          "script-src 'nonce-<nonce>' vscode-resource:; " +
          "img-src vscode-resource: data:; font-src vscode-resource:; " +
          "form-action 'none';",
      ),
    );
  });

  it("keeps the document structure and puts one nonce on every script", () => {
    const out = build("dark");
    const nonce = cspNonce(out);
    expect(out).toContain("<title>Flow Home</title>");
    expect(out).toContain('id="root"');
    expect(out).toContain("window.FLOW_HOME_INIT =");
    expect(out).toContain(`<script nonce="${nonce}" src=`);
    for (const tag of out.match(/<script\b[^>]*>/g) ?? []) {
      expect(tag).toContain(`nonce="${nonce}"`);
    }
  });
});
