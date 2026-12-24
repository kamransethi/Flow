/**
 * Standalone spreadsheet custom editor (spec 196): VS Code owns dirty state,
 * save, revert and close prompts; read failures show the shared-chrome error
 * page with Retry.
 */
import * as vscode from "vscode";
import { makeMockPanel } from "../../../__mocks__/vscode";

const readXlsxAsIcBase64 = jest.fn();
const writeIcBase64AsXlsx = jest.fn();
jest.mock("../../../editor/xlsx/xlsxHost", () => ({
  readXlsxAsIcBase64: (...args: unknown[]) => readXlsxAsIcBase64(...args),
  writeIcBase64AsXlsx: (...args: unknown[]) => writeIcBase64AsXlsx(...args),
}));
const flashSuccess = jest.fn();
jest.mock("../../../features/notifications", () => ({
  flashSuccess: (...args: unknown[]) => flashSuccess(...args),
}));
jest.mock("../../../core/logger", () => ({
  logInfo: jest.fn(),
  logWarn: jest.fn(),
  logError: jest.fn(),
}));

import { registerSpreadsheetFileEditor } from "../../../editor/xlsx/xlsxCustomEditor";
import type { SpreadsheetDocument } from "../../../editor/xlsx/spreadsheetDocument";

const windowMock = vscode.window as unknown as {
  registerCustomEditorProvider: jest.Mock;
};
const registerCustomEditorProvider = jest.fn((..._args: unknown[]) => ({
  dispose: jest.fn(),
}));
const fs = vscode.workspace.fs as unknown as {
  readFile: jest.Mock;
  writeFile: jest.Mock;
  delete: jest.Mock;
};

const context = {
  extensionUri: vscode.Uri.file("/ext"),
  globalState: { get: jest.fn(), update: jest.fn() },
} as unknown as vscode.ExtensionContext;
const token = {} as vscode.CancellationToken;

function provider(): {
  openCustomDocument: (
    uri: vscode.Uri,
    openContext: vscode.CustomDocumentOpenContext,
  ) => Promise<SpreadsheetDocument>;
  resolveCustomEditor: (
    doc: SpreadsheetDocument,
    panel: vscode.WebviewPanel,
    token: vscode.CancellationToken,
  ) => Promise<void>;
  saveCustomDocument: (
    doc: SpreadsheetDocument,
    token: vscode.CancellationToken,
  ) => Promise<void>;
  revertCustomDocument: (
    doc: SpreadsheetDocument,
    token: vscode.CancellationToken,
  ) => Promise<void>;
  onDidChangeCustomDocument: (listener: (e: unknown) => void) => unknown;
} {
  registerCustomEditorProvider.mockClear();
  registerSpreadsheetFileEditor(context);
  return registerCustomEditorProvider.mock.calls[0][1] as unknown as ReturnType<
    typeof provider
  >;
}

async function openCsv(csv = "a,b\n1,2"): Promise<{
  doc: SpreadsheetDocument;
  panel: ReturnType<typeof makeMockPanel>;
  changed: jest.Mock;
}> {
  const p = provider();
  const changed = jest.fn();
  (
    p as unknown as {
      onDidChangeCustomDocument: (fn: (e: unknown) => void) => void;
    }
  ).onDidChangeCustomDocument(changed);
  fs.readFile.mockResolvedValueOnce(Buffer.from(csv, "utf8"));
  const uri = vscode.Uri.file("/ws/data.csv");
  const doc = await p.openCustomDocument(uri, {} as never);
  const panel = makeMockPanel();
  await p.resolveCustomEditor(
    doc,
    panel as unknown as vscode.WebviewPanel,
    token,
  );
  return { doc, panel, changed };
}

beforeEach(() => {
  jest.clearAllMocks();
  windowMock.registerCustomEditorProvider = registerCustomEditorProvider;
  (vscode.commands.executeCommand as jest.Mock).mockResolvedValue(undefined);
  fs.writeFile.mockResolvedValue(undefined);
});

describe("registerSpreadsheetFileEditor", () => {
  it("registers a CustomEditorProvider for the workbook view type", () => {
    const disposable = registerSpreadsheetFileEditor(context);
    expect(registerCustomEditorProvider).toHaveBeenCalledWith(
      "flow.spreadsheet",
      expect.objectContaining({
        openCustomDocument: expect.any(Function),
        saveCustomDocument: expect.any(Function),
        revertCustomDocument: expect.any(Function),
      }),
      {
        webviewOptions: { retainContextWhenHidden: true },
        supportsMultipleEditorsPerDocument: false,
      },
    );
    expect(disposable).toBeDefined();
  });
});

describe("standalone spreadsheet editor", () => {
  it("uses the shared title label and mutes the file name", async () => {
    const { panel } = await openCsv();
    expect(panel.webview.html).toContain('"title":"Spreadsheet — data.csv"');
    expect(panel.webview.html).toContain('"standalone":true');
  });

  it("tracks webview edits as dirty state, saves them and flashes success", async () => {
    const { doc, panel, changed } = await openCsv("a,b");
    panel.simulateMessage({
      type: "spreadsheetDocumentChanged",
      csv: "a,b\nchanged",
      meta: null,
      format: "csv",
    });
    await Promise.resolve();
    expect(changed).toHaveBeenCalledTimes(1);
    expect(doc.isDirty).toBe(true);

    const p = provider();
    await p.saveCustomDocument(doc, token);
    expect(fs.writeFile).toHaveBeenCalledWith(
      expect.objectContaining({ fsPath: "/ws/data.csv" }),
      expect.any(Buffer),
    );
    const written = fs.writeFile.mock.calls.at(-1)?.[1] as Buffer;
    expect(Buffer.from(written).toString("utf8")).toBe("a,b\nchanged");
    expect(doc.isDirty).toBe(false);
    expect(flashSuccess).toHaveBeenCalledWith("Spreadsheet saved");
  });

  it("Save triggers VS Code's save flow instead of writing directly", async () => {
    const { panel, changed } = await openCsv("a,b");
    panel.simulateMessage({
      type: "spreadsheetPanelSave",
      csv: "a,b\nsave-button",
      meta: null,
      format: "csv",
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(changed).toHaveBeenCalled();
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "workbench.action.files.save",
    );
    expect(fs.writeFile).not.toHaveBeenCalled();
  });

  it("saves and backs up xlsx files through the xlsx bridge", async () => {
    const p = provider();
    readXlsxAsIcBase64.mockReturnValueOnce("IC1");
    const doc = await p.openCustomDocument(vscode.Uri.file("/ws/book.xlsx"), {
      backupId: "file:///backup.json",
    } as never);
    expect(readXlsxAsIcBase64).toHaveBeenCalledWith("/ws/book.xlsx");
    expect(doc.format).toBe("xlsx");
    expect(doc.icBase64).toBe("IC1");
  });

  it("reverts to the file on disk and re-renders the webview", async () => {
    const { doc, panel } = await openCsv("a,b");
    panel.simulateMessage({
      type: "spreadsheetDocumentChanged",
      csv: "dirty",
      meta: null,
      format: "csv",
    });
    await Promise.resolve();
    fs.readFile.mockResolvedValueOnce(Buffer.from("from disk", "utf8"));
    await provider().revertCustomDocument(doc, token);
    expect(doc.csv).toBe("from disk");
    expect(panel.webview.html).toContain("from disk");
  });

  it("shows recovered backup edits even when the file cannot be read", async () => {
    const p = provider();
    const uri = vscode.Uri.file("/ws/recovered.csv");
    fs.readFile
      .mockRejectedValueOnce(new Error("EACCES denied"))
      .mockResolvedValueOnce(
        Buffer.from(
          JSON.stringify({ format: "csv", csv: "recovered,data" }),
          "utf8",
        ),
      );
    const doc = await p.openCustomDocument(uri, {
      backupId: "file:///backup.json",
    } as never);
    const panel = makeMockPanel();
    await p.resolveCustomEditor(
      doc,
      panel as unknown as vscode.WebviewPanel,
      token,
    );
    expect(doc.loadError).toBeNull();
    expect(doc.csv).toBe("recovered,data");
    expect(panel.webview.html).not.toContain(
      "This spreadsheet could not be opened",
    );
    expect(panel.webview.html).toContain("recovered,data");
  });

  it("keeps recovered edits when a retry finds disk content", async () => {
    const p = provider();
    const uri = vscode.Uri.file("/ws/recovered.csv");
    fs.readFile
      .mockRejectedValueOnce(new Error("EACCES denied"))
      .mockResolvedValueOnce(
        Buffer.from(
          JSON.stringify({ format: "csv", csv: "recovered" }),
          "utf8",
        ),
      )
      .mockResolvedValueOnce(Buffer.from("disk content", "utf8"));
    const doc = await p.openCustomDocument(uri, {
      backupId: "file:///backup.json",
    } as never);
    await expect(doc.reloadFromDisk()).resolves.toBe(true);
    expect(doc.csv).toBe("recovered");
    expect(doc.isDirty).toBe(true);
  });

  it("shows the error page and keeps content when revert cannot read disk", async () => {
    const { doc, panel } = await openCsv("a,b");
    panel.simulateMessage({
      type: "spreadsheetDocumentChanged",
      csv: "unsaved",
      meta: null,
      format: "csv",
    });
    await Promise.resolve();
    fs.readFile.mockRejectedValueOnce(new Error("EPERM locked"));
    await provider().revertCustomDocument(doc, token);
    expect(doc.csv).toBe("unsaved");
    expect(doc.loadError).toBe("EPERM locked");
    expect(panel.webview.html).toContain("EPERM locked");
  });

  it("refuses save-as conversions it cannot represent instead of corrupting the file", async () => {
    const { doc } = await openCsv("a,b");
    await expect(
      doc.saveAs(vscode.Uri.file("/ws/out.xlsx"), token),
    ).rejects.toThrow(/needs the workbook data/);
    expect(fs.writeFile).not.toHaveBeenCalled();
  });

  it("shows a shared-chrome error page with Retry and reloads on retry", async () => {
    const p = provider();
    const uri = vscode.Uri.file("/ws/broken.csv");
    fs.readFile.mockRejectedValueOnce(new Error("EACCES denied"));
    const doc = await p.openCustomDocument(uri, {} as never);
    const panel = makeMockPanel();
    await p.resolveCustomEditor(
      doc,
      panel as unknown as vscode.WebviewPanel,
      token,
    );
    expect(panel.webview.html).toContain("<!DOCTYPE html>");
    expect(panel.webview.html).toContain("Content-Security-Policy");
    expect(panel.webview.html).toContain('data-theme="light"');
    expect(panel.webview.html).toContain("FLOW_SHEET_INIT");
    expect(panel.webview.html).toContain("EACCES denied");

    fs.readFile.mockResolvedValueOnce(Buffer.from("name\nAda", "utf8"));
    panel.simulateMessage({ type: "spreadsheetPanelRetry" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(doc.loadError).toBeNull();
    expect(panel.webview.html).toContain("FLOW_SHEET_INIT");
    expect(panel.webview.html).toContain("Ada");
  });
});
