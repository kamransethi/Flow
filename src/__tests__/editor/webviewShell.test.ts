/**
 * Spec 177: the single nonce generator, CSP builder and HTML document
 * skeleton every host-built webview page goes through.
 */
import {
  buildWebviewCsp,
  escapeAttr,
  getNonce,
  webviewCspMeta,
  webviewHtml,
} from "../../editor/webviewShell";
import { parseCsp, rawCsp } from "../helpers/csp";

const webview = { cspSource: "vscode-webview:" };

describe("getNonce", () => {
  it("returns 32 alphanumeric characters", () => {
    expect(getNonce()).toMatch(/^[A-Za-z0-9]{32}$/);
  });

  it("returns a fresh value each call", () => {
    expect(getNonce()).not.toBe(getNonce());
  });
});

describe("buildWebviewCsp", () => {
  it("starts from default-src 'none' even with no options", () => {
    expect(buildWebviewCsp("vscode-webview:")).toBe("default-src 'none';");
  });

  it("composes directives from the typed options", () => {
    const csp = buildWebviewCsp("vscode-webview:", {
      nonce: "abc",
      scripts: ["vscode-webview:", "'wasm-unsafe-eval'"],
      styles: ["'unsafe-inline'"],
      connect: ["data:"],
      fonts: ["data:"],
      images: ["https:", "data:", "blob:"],
      workers: ["blob:"],
      media: ["data:", "blob:"],
      manifests: [],
      baseUri: "'none'",
      formAction: "'none'",
    });
    expect(csp).toContain("default-src 'none';");
    expect(csp).toContain(
      "script-src 'nonce-abc' vscode-webview: 'wasm-unsafe-eval';",
    );
    expect(csp).toContain("style-src vscode-webview: 'unsafe-inline';");
    expect(csp).toContain("connect-src vscode-webview: data:;");
    expect(csp).toContain("font-src vscode-webview: data:;");
    expect(csp).toContain("img-src vscode-webview: https: data: blob:;");
    expect(csp).toContain("worker-src blob:;");
    expect(csp).toContain("media-src vscode-webview: data: blob:;");
    expect(csp).toContain("manifest-src vscode-webview:;");
    expect(csp).toContain("base-uri 'none';");
    expect(csp).toContain("form-action 'none';");
  });

  it("omits directives that are not requested and keeps nonce-only scripts", () => {
    const csp = buildWebviewCsp("vscode-webview:", { nonce: "abc" });
    expect(csp).toBe("default-src 'none'; script-src 'nonce-abc';");
  });

  it("lets script-src omit the cspSource when scripts do not load from it", () => {
    const csp = buildWebviewCsp("vscode-webview:", {
      nonce: "abc",
      scripts: ["'wasm-unsafe-eval'"],
    });
    expect(csp).toContain("script-src 'nonce-abc' 'wasm-unsafe-eval';");
    expect(csp).not.toMatch(/script-src[^;]*vscode-webview:/);
  });
});

describe("webviewCspMeta / escapeAttr", () => {
  it("escapes quotes in the CSP content attribute", () => {
    const meta = webviewCspMeta('x" onload="y', { styles: [] });
    expect(meta).toContain('content="default-src');
    expect(meta).not.toContain('" onload="');
    expect(meta).toContain("&quot;");
  });

  it("escapes markup characters", () => {
    expect(escapeAttr(`<a href="x">&'`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&amp;'",
    );
  });
});

describe("webviewHtml", () => {
  it("renders the document skeleton, head, body and theme attributes", () => {
    const html = webviewHtml({
      webview,
      title: "My panel",
      htmlAttrs: 'lang="en" data-theme="dark"',
      bodyAttrs: 'data-theme="dark"',
      head: '<link rel="stylesheet" href="a.css">',
      body: '<div id="root"></div>\n<script nonce="n1" src="a.js"></script>',
      nonce: "n1",
      csp: {
        scripts: ["vscode-webview:"],
        styles: ["'unsafe-inline'"],
      },
    });
    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html.endsWith("</html>")).toBe(true);
    expect(html).toContain('<html lang="en" data-theme="dark">');
    expect(html).toContain('<meta charset="UTF-8">');
    expect(html).toContain(
      '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
    );
    expect(html).toContain("<title>My panel</title>");
    expect(html).toContain('<link rel="stylesheet" href="a.css">');
    expect(html).toContain('<body data-theme="dark">');
    expect(html).toContain('<div id="root"></div>');
    expect(parseCsp(html)).toBe(
      "default-src 'none'; script-src 'nonce-<nonce>' vscode-webview:; " +
        "style-src 'unsafe-inline' vscode-webview:",
    );
  });

  it("emits no nonce in script-src when the document has no inline scripts", () => {
    const html = webviewHtml({
      webview,
      title: "Graph",
      body: '<script src="graph.js"></script>',
      csp: { scripts: ["vscode-webview:"] },
    });
    expect(rawCsp(html)).not.toContain("'nonce-");
  });

  it("escapes a hostile title and attribute value", () => {
    const html = webviewHtml({
      webview,
      title: "</title><script>alert(1)</script>",
      body: "<div></div>",
    });
    expect(html).not.toContain("<script>alert(1)");
    expect(html).toContain(
      "<title>&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;</title>",
    );
  });

  it("escapes `</script>` inside injected init data", () => {
    const html = webviewHtml({
      webview,
      title: "Init",
      body: '<div id="root"></div>',
      nonce: "n1",
      init: {
        global: "FLOW_TEST_INIT",
        data: { csv: "a,b\n</script><script>alert(1)</script>" },
      },
      csp: { scripts: ["vscode-webview:"] },
    });
    expect(html).not.toContain("</script><script>alert(1)");
    expect(html).toContain("\\u003c/script>");
    expect(html).toContain("window.FLOW_TEST_INIT =");
  });

  it("resolves dist assets in order: css links then init then js script", () => {
    const html = webviewHtml({
      webview: {
        cspSource: "vscode-webview:",
        asWebviewUri: (u) => ({ toString: () => `webview:${u.toString()}` }),
      },
      title: "Assets",
      body: '<div id="root"></div>',
      extensionUri: {
        path: "/ext",
        fsPath: "/ext",
        scheme: "file",
        toString: () => "file:///ext",
      } as never,
      assets: ["webview.css", "panel.css", "panel.js"],
      init: { global: "FLOW_ASSETS_INIT", data: { ok: true } },
      nonce: "n1",
      csp: { styles: ["'unsafe-inline'"], scripts: ["vscode-webview:"] },
    });
    expect(html).toContain('href="webview:file:///ext/dist/webview.css"');
    expect(html).toContain('href="webview:file:///ext/dist/panel.css"');
    expect(html.indexOf("window.FLOW_ASSETS_INIT")).toBeLessThan(
      html.indexOf('src="webview:file:///ext/dist/panel.js"'),
    );
    expect(html).toContain("script-src 'nonce-n1' vscode-webview:");
  });

  it("throws when init data is supplied without a nonce", () => {
    expect(() =>
      webviewHtml({
        webview,
        title: "Init",
        body: "<div></div>",
        init: { global: "FLOW_X_INIT", data: {} },
      }),
    ).toThrow(/requires a nonce/);
  });

  it("keeps form-action when a builder sets it", () => {
    const html = webviewHtml({
      webview,
      title: "Form",
      body: "<div></div>",
      csp: { formAction: "'none'" },
    });
    expect(rawCsp(html)).toContain("form-action 'none'");
  });
});
