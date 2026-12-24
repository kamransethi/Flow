/**
 * @jest-environment jsdom
 *
 * Each webview bundle entry must apply the theme the host rendered and follow
 * FLOW_THEME_UPDATE broadcasts (ADR 0004).
 */
import { MessageType } from "../../../shared/messageTypes";

jest.mock("react-dom/client", () => ({
  createRoot: () => ({ render: jest.fn() }),
}));
jest.mock("../../../webview/chrome/settings/SettingsPanel", () => ({
  SettingsPanel: () => null,
}));
jest.mock("../../../webview/shared/fonts.css", () => ({}), { virtual: true });
jest.mock("../../../webview/settings/settingsPanel.generated.css", () => ({}), {
  virtual: true,
});
jest.mock("@vscode/codicons/dist/codicon.css", () => ({}), { virtual: true });

function broadcast(theme: string): void {
  window.dispatchEvent(
    new MessageEvent("message", {
      data: { type: MessageType.FLOW_THEME_UPDATE, theme },
    }),
  );
}

describe("settings panel entry", () => {
  it("applies the host theme and follows FLOW_THEME_UPDATE", async () => {
    document.documentElement.setAttribute("data-theme", "dark");
    document.body.innerHTML = '<div id="settings-root"></div>';
    await jest.isolateModulesAsync(async () => {
      await import("../../../webview/settings/settingsPanelEntry");
    });
    document.dispatchEvent(new Event("DOMContentLoaded"));
    expect(document.body.getAttribute("data-theme")).toBe("dark");

    broadcast("light");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(document.body.getAttribute("data-theme")).toBe("light");
  });

  it("ignores the retired SETTINGS_THEME_UPDATE message", () => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type: "theme.update", theme: "dark" },
      }),
    );
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });
});

describe("pdf panel entry", () => {
  it("applies init.theme and follows FLOW_THEME_UPDATE", async () => {
    jest.resetModules();
    jest.doMock("../../../webview/pdf-panel/pdfViewerApp", () => ({
      PdfViewerApp: jest.fn().mockImplementation(() => ({})),
    }));
    jest.doMock("pdfjs-dist/web/pdf_viewer.css", () => ({}), { virtual: true });
    jest.doMock("../../../webview/pdf-panel/pdf-panel.css", () => ({}), {
      virtual: true,
    });
    jest.doMock("../../../webview/shared/fonts.css", () => ({}), {
      virtual: true,
    });
    document.body.innerHTML = '<div id="root"></div>';
    (window as unknown as { FLOW_PDF_INIT: unknown }).FLOW_PDF_INIT = {
      title: "t",
      theme: "dark",
    };
    await jest.isolateModulesAsync(async () => {
      await import("../../../webview/pdf-panel/index");
    });
    expect(document.body.getAttribute("data-theme")).toBe("dark");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    broadcast("light");
    expect(document.body.getAttribute("data-theme")).toBe("light");
  });
});

describe("spreadsheet panel entry", () => {
  it("applies init.theme and follows FLOW_THEME_UPDATE", async () => {
    jest.resetModules();
    jest.doMock("react-dom/client", () => ({
      createRoot: () => ({ render: jest.fn() }),
    }));
    jest.doMock("../../../webview/spreadsheet-panel/SpreadsheetApp", () => ({
      SpreadsheetApp: () => null,
    }));
    document.body.innerHTML = '<div id="root"></div>';
    const w = window as unknown as Record<string, unknown>;
    w.FLOW_SHEET_INIT = {
      csv: "",
      meta: null,
      format: "csv",
      requestId: "r",
      title: "t",
      theme: "dark",
    };
    await jest.isolateModulesAsync(async () => {
      await import("../../../webview/spreadsheet-panel/index");
    });
    expect(document.body.getAttribute("data-theme")).toBe("dark");
    broadcast("light");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });
});
