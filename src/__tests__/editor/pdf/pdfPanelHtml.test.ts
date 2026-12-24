jest.mock("vscode", () => ({
  Uri: {
    joinPath: (base: { path: string }, ...parts: string[]) => ({
      path: [base.path, ...parts].join("/"),
    }),
  },
}));

import { buildPdfPanelHtml } from "../../../editor/pdf/pdfPanelHtml";

const webview = {
  cspSource: "https://csp.test",
  asWebviewUri: (u: { path: string }) => ({
    toString: () => `https://csp.test${u.path}`,
  }),
};

function html(title = "doc.pdf") {
  return buildPdfPanelHtml(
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

describe("buildPdfPanelHtml", () => {
  it("allows no remote origin other than the webview source", () => {
    const policy = csp(html());
    expect(policy).not.toMatch(/https?:\/\/(?!csp\.test)/);
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("worker-src blob:");
    expect(policy).toContain("form-action 'none'");
  });

  it("never allows eval or inline scripts without a nonce", () => {
    const policy = csp(html());
    expect(policy).not.toContain("'unsafe-eval'");
    expect(policy).toMatch(
      /script-src 'nonce-[^']+' https:\/\/csp\.test 'wasm-unsafe-eval'/,
    );
  });

  it("injects trailing-slash asset directories for pdf.js", () => {
    const out = html();
    expect(out).toContain('"cMapUrl":"https://csp.test/ext/dist/pdfjs/cmaps/"');
    expect(out).toContain(
      '"standardFontDataUrl":"https://csp.test/ext/dist/pdfjs/standard_fonts/"',
    );
    expect(out).toContain(
      '"workerSrc":"https://csp.test/ext/dist/pdfjs/pdf.worker.min.mjs"',
    );
  });

  it("escapes the title in markup and in the init script", () => {
    const out = html("</title><script>alert(1)</script>");
    expect(out).not.toContain("<script>alert(1)");
    expect(out).toContain("&lt;/title&gt;");
    expect(out).toContain("\\u003c/title>");
  });
});
