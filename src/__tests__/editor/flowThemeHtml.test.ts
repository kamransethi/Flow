import * as vscode from "vscode";
import * as extensionConfig from "../../config/extensionConfig";
import { MarkdownEditorProvider } from "../../editor/MarkdownEditorProvider";
import { buildSpreadsheetPanelHtml } from "../../editor/xlsx/spreadsheetPanelHtml";
import { buildPdfPanelHtml } from "../../editor/pdf/pdfPanelHtml";

const webview = {
  cspSource: "vscode-webview:",
  asWebviewUri: (u: { path?: string; fsPath?: string }) => ({
    toString: () => `vscode-webview://${u.fsPath ?? u.path}`,
  }),
} as unknown as vscode.Webview;
const extUri = { fsPath: "/ext", path: "/ext" } as unknown as vscode.Uri;

const htmlTag = (html: string) => /<html[^>]*>/.exec(html)?.[0] ?? "";

describe("server-rendered Flow theme", () => {
  afterEach(() => jest.restoreAllMocks());

  it.each(["dark", "light"] as const)(
    "MarkdownEditorProvider renders %s on <html> and <body>, no inline applier",
    (theme) => {
      jest
        .spyOn(extensionConfig, "getExtensionConfig")
        .mockReturnValue({ theme, themePreset: "flow" } as never);
      const provider = new MarkdownEditorProvider({
        extensionUri: extUri,
        subscriptions: [],
      } as unknown as vscode.ExtensionContext);

      const html = (
        provider as unknown as { getHtmlForWebview(w: vscode.Webview): string }
      ).getHtmlForWebview(webview);

      expect(htmlTag(html)).toContain(
        `data-theme="${theme}" data-theme-preset="flow" data-flow-mode="${theme}" style="color-scheme:${theme}"`,
      );
      expect(html).toMatch(
        new RegExp(
          `<body data-theme="${theme}" data-theme-preset="flow" data-flow-mode="${theme}"`,
        ),
      );
      expect(html).not.toContain("flowApplyTheme");
    },
  );

  it("passes the full mode to panel init payloads so Evening chrome stays dark", () => {
    const pdf = buildPdfPanelHtml(
      webview,
      extUri,
      "a.pdf",
      "evening",
      "nordic-paper",
    );
    expect(pdf).toContain('"theme":"evening"');
    expect(htmlTag(pdf)).toContain(
      'data-theme="dark" data-theme-preset="nordic-paper" data-flow-mode="evening"',
    );
  });

  it("renders Evening as dark chrome with data-flow-mode evening", () => {
    jest.spyOn(extensionConfig, "getExtensionConfig").mockReturnValue({
      theme: "evening",
      themePreset: "nordic-paper",
    } as never);
    const provider = new MarkdownEditorProvider({
      extensionUri: extUri,
      subscriptions: [],
    } as unknown as vscode.ExtensionContext);

    const html = (
      provider as unknown as { getHtmlForWebview(w: vscode.Webview): string }
    ).getHtmlForWebview(webview);

    expect(htmlTag(html)).toContain(
      'data-theme="dark" data-theme-preset="nordic-paper" data-flow-mode="evening" style="color-scheme:dark"',
    );
    expect(html).toMatch(
      /<body data-theme="dark" data-theme-preset="nordic-paper" data-flow-mode="evening"/,
    );
  });

  it("renders the selected preset on the Markdown editor shell", () => {
    jest.spyOn(extensionConfig, "getExtensionConfig").mockReturnValue({
      theme: "light",
      themePreset: "warm-editorial",
    } as never);
    const provider = new MarkdownEditorProvider({
      extensionUri: extUri,
      subscriptions: [],
    } as unknown as vscode.ExtensionContext);

    const html = (
      provider as unknown as { getHtmlForWebview(w: vscode.Webview): string }
    ).getHtmlForWebview(webview);

    expect(htmlTag(html)).toContain('data-theme-preset="warm-editorial"');
    expect(html).toContain(
      '<body data-theme="light" data-theme-preset="warm-editorial"',
    );
  });

  it("spreadsheet panel renders the theme on <html> and <body>", () => {
    const html = buildSpreadsheetPanelHtml(
      webview,
      extUri,
      {
        csv: "",
        meta: null,
        format: "csv",
        icBase64: null,
        requestId: "r",
        standalone: true,
        title: "t",
      },
      "dark",
      "Consolas",
      "fintech-slate",
    );
    expect(htmlTag(html)).toContain(
      'data-theme="dark" data-theme-preset="fintech-slate" data-flow-mode="dark"',
    );
    expect(html).toContain(
      '<body data-theme="dark" data-theme-preset="fintech-slate" data-flow-mode="dark">',
    );
  });

  it("pdf panel renders the theme and rejects unvalidated values", () => {
    const dark = buildPdfPanelHtml(
      webview,
      extUri,
      "a.pdf",
      "dark",
      "nordic-paper",
    );
    expect(htmlTag(dark)).toContain(
      'data-theme="dark" data-theme-preset="nordic-paper" data-flow-mode="dark" style="color-scheme:dark"',
    );
    const hostile = buildPdfPanelHtml(
      webview,
      extUri,
      "a.pdf",
      '"><x',
      'y" onload="z',
    );
    expect(htmlTag(hostile)).toContain(
      'data-theme="light" data-theme-preset="flow"',
    );
    expect(hostile).not.toContain('"><x');
    expect(hostile).not.toContain('onload="z');
  });
});
