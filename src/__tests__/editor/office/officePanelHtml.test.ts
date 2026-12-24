const asWebviewUri = jest.fn((u: { path: string }) => ({
  toString: () => `https://csp.test${u.path}`,
}));

jest.mock("vscode", () => ({
  Uri: {
    joinPath: (base: { path: string }, ...parts: string[]) => ({
      path: [base.path, ...parts].join("/"),
    }),
  },
}));

import { buildOfficePanelHtml } from "../../../editor/office/officePanelHtml";

const webview = {
  cspSource: "https://csp.test",
  asWebviewUri,
};

function html(title = "report.docx") {
  return buildOfficePanelHtml(
    webview as never,
    { path: "/ext" } as never,
    title,
    "dark",
  );
}

function csp(source: string): string {
  const m = /Content-Security-Policy"\s+content="([^"]+)"/.exec(source);
  if (!m) throw new Error("no CSP");
  return m[1].replace(/\s+/g, " ");
}

describe("buildOfficePanelHtml", () => {
  it("allows no remote origin other than the webview source", () => {
    const policy = csp(html());
    expect(policy).not.toMatch(/https?:\/\/(?!csp\.test)/);
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("worker-src blob:");
    expect(policy).toContain("form-action 'none'");
    expect(policy).toContain("font-src https://csp.test;");
    expect(policy).toContain("connect-src https://csp.test blob:;");
  });

  it("never allows eval or inline scripts without a nonce", () => {
    const policy = csp(html());
    expect(policy).not.toContain("'unsafe-eval'");
    expect(policy).toMatch(
      /script-src 'nonce-[^']+' https:\/\/csp\.test 'wasm-unsafe-eval'/,
    );
  });

  it("injects both parser WASM asset URLs", () => {
    const out = html();
    expect(out).toContain(
      '"docxWasmUrl":"https://csp.test/ext/dist/ooxml/docx_parser_bg.wasm"',
    );
    expect(out).toContain(
      '"pptxWasmUrl":"https://csp.test/ext/dist/ooxml/pptx_parser_bg.wasm"',
    );
  });

  it("escapes the title in markup and in the init script", () => {
    const out = html("</title><script>alert(1)</script>");
    expect(out).not.toContain("<script>alert(1)");
    expect(out).toContain("&lt;/title&gt;");
    expect(out).toContain("\\u003c/title>");
  });
});
