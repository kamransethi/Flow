/**
 * Regression: the spreadsheet panel's CSP had no font-src, and default-src is
 * 'none', so the codicon font was blocked and the "Formula reference" button
 * rendered as an empty square.
 */

import * as vscode from "vscode";
import { buildSpreadsheetPanelHtml } from "../../../editor/xlsx/spreadsheetPanelHtml";

const webview = {
  cspSource: "vscode-webview:",
  asWebviewUri: (u: { path?: string; fsPath?: string }) => ({
    toString: () => `vscode-webview://${u.fsPath ?? u.path}`,
  }),
} as unknown as vscode.Webview;
const extUri = { fsPath: "/ext", path: "/ext" } as unknown as vscode.Uri;

describe("buildSpreadsheetPanelHtml CSP", () => {
  const html = buildSpreadsheetPanelHtml(
    webview,
    extUri,
    {
      csv: "",
      meta: null,
      format: "xlsx",
      icBase64: null,
      requestId: "r",
      standalone: true,
      title: "t",
    },
    "light",
    "Consolas",
  );
  const csp = /Content-Security-Policy"\s+content="([^"]*)"/.exec(html)?.[1];

  it("allows fonts from the extension so the codicon font loads", () => {
    expect(csp).toMatch(/font-src vscode-webview:/);
  });

  it("keeps default-src locked down", () => {
    expect(csp).toMatch(/default-src 'none'/);
  });

  it("sets form-action none like the other viewers", () => {
    expect(csp).toMatch(/form-action 'none'/);
  });

  it("escapes a CSV payload containing </script> in the init data", () => {
    const hostile = buildSpreadsheetPanelHtml(
      webview,
      extUri,
      {
        csv: "a,b\n</script><script>alert(1)</script>",
        meta: null,
        format: "csv",
        icBase64: null,
        requestId: "r",
        standalone: true,
        title: "t",
      },
      "light",
      "Consolas",
    );
    expect(hostile).not.toContain("</script><script>alert(1)");
    expect(hostile).toContain("\\u003c/script>");
  });
});
