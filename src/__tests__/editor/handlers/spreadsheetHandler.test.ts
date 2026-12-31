/** Tests for the full-screen IronCalc spreadsheet panel handler. */

import * as vscode from "vscode";
import { registerSpreadsheetHandlers } from "../../../editor/handlers/spreadsheetHandler";
import { MessageType } from "../../../shared/messageTypes";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";
import { makeMockPanel } from "../../../__mocks__/vscode";
import * as xlsxHost from "../../../editor/xlsx/xlsxHost";

function makeExtContext(): vscode.ExtensionContext {
  const store = new Map<string, unknown>();
  return {
    extensionUri: vscode.Uri.file("/ext"),
    globalState: {
      get: (key: string, defaultValue?: unknown) =>
        store.has(key) ? store.get(key) : defaultValue,
      update: async (key: string, value: unknown) => {
        store.set(key, value);
      },
    },
  } as unknown as vscode.ExtensionContext;
}

const mockExtContext = makeExtContext();

describe("registerSpreadsheetHandlers", () => {
  it("registers OPEN_SPREADSHEET_EDITOR", () => {
    const router = makeRouter();
    registerSpreadsheetHandlers(router as never, mockExtContext);
    expect(router.handlers.has(MessageType.OPEN_SPREADSHEET_EDITOR)).toBe(true);
  });
});

describe("handleOpenSpreadsheetEditor", () => {
  beforeEach(() => jest.clearAllMocks());

  it("opens a spreadsheet panel", async () => {
    const panel = makeMockPanel();
    const createPanel = jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);
    const router = makeRouter();
    registerSpreadsheetHandlers(router as never, mockExtContext);

    await router.dispatch(
      MessageType.OPEN_SPREADSHEET_EDITOR,
      { type: MessageType.OPEN_SPREADSHEET_EDITOR, requestId: "s1", csv: "" },
      buildTestContext(),
    );

    expect(createPanel).toHaveBeenCalledWith(
      "flowSpreadsheet",
      "Spreadsheet — test.md",
      vscode.ViewColumn.Beside,
      expect.objectContaining({ enableScripts: true }),
    );
  });

  it("returns CSV content to the markdown webview when a CSV panel saves", async () => {
    const panel = makeMockPanel();
    jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);
    const router = makeRouter();
    const ctx = buildTestContext();
    registerSpreadsheetHandlers(router as never, mockExtContext);

    await router.dispatch(
      MessageType.OPEN_SPREADSHEET_EDITOR,
      { type: MessageType.OPEN_SPREADSHEET_EDITOR, requestId: "s1", csv: "" },
      ctx,
    );
    panel.simulateMessage({
      type: MessageType.SPREADSHEET_PANEL_SAVE,
      requestId: "s1",
      csv: "x,y\n3,4",
      meta: null,
    });

    expect(ctx.sent).toEqual([
      expect.objectContaining({
        type: MessageType.SPREADSHEET_SAVED,
        requestId: "s1",
        csv: "x,y\n3,4",
        format: "csv",
      }),
    ]);
  });

  it("disposes the panel on cancel", async () => {
    const panel = makeMockPanel();
    jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);
    const router = makeRouter();
    registerSpreadsheetHandlers(router as never, mockExtContext);

    await router.dispatch(
      MessageType.OPEN_SPREADSHEET_EDITOR,
      { type: MessageType.OPEN_SPREADSHEET_EDITOR, requestId: "s1", csv: "" },
      buildTestContext(),
    );
    panel.simulateMessage({ type: MessageType.SPREADSHEET_PANEL_CANCEL });

    expect(panel.dispose).toHaveBeenCalled();
  });
});

describe("handleOpenSpreadsheetEditor — .xlsx routing", () => {
  beforeEach(() => jest.restoreAllMocks());

  it("loads .xlsx as IronCalc bytes, not utf8-decoded CSV", async () => {
    const panel = makeMockPanel();
    jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);
    const readSpy = jest
      .spyOn(xlsxHost, "readXlsxAsIcBase64")
      .mockReturnValue("aWNieXRlcw==");
    const router = makeRouter();
    registerSpreadsheetHandlers(router as never, mockExtContext);

    await router.dispatch(
      MessageType.OPEN_SPREADSHEET_EDITOR,
      {
        type: MessageType.OPEN_SPREADSHEET_EDITOR,
        requestId: "s1",
        csv: "garbled-binary-text-should-be-ignored",
        meta: null,
        format: "xlsx",
        filePath: "./sheet.xlsx",
      },
      buildTestContext(),
    );

    expect(readSpy).toHaveBeenCalledWith(expect.stringContaining("sheet.xlsx"));
    expect(panel.webview.html).toContain('"format":"xlsx"');
    expect(panel.webview.html).toContain('"icBase64":"aWNieXRlcw=="');
    expect(panel.webview.html).not.toContain("garbled-binary-text");
  });

  it("detects .xlsx from the extension when format is omitted", async () => {
    const panel = makeMockPanel();
    jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);
    const readSpy = jest
      .spyOn(xlsxHost, "readXlsxAsIcBase64")
      .mockReturnValue("aWNieXRlcw==");
    const router = makeRouter();
    registerSpreadsheetHandlers(router as never, mockExtContext);

    await router.dispatch(
      MessageType.OPEN_SPREADSHEET_EDITOR,
      {
        type: MessageType.OPEN_SPREADSHEET_EDITOR,
        requestId: "s1",
        csv: "",
        meta: null,
        filePath: "./sheet.xlsx",
      },
      buildTestContext(),
    );

    expect(readSpy).toHaveBeenCalled();
  });

  it("stages panel ic bytes without writing the .xlsx immediately", async () => {
    const panel = makeMockPanel();
    jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);
    jest.spyOn(xlsxHost, "readXlsxAsIcBase64").mockReturnValue("initial-bytes");
    const writeSpy = jest
      .spyOn(xlsxHost, "writeIcBase64AsXlsx")
      .mockImplementation(() => {});
    const router = makeRouter();
    const ctx = buildTestContext();
    registerSpreadsheetHandlers(router as never, mockExtContext);

    await router.dispatch(
      MessageType.OPEN_SPREADSHEET_EDITOR,
      {
        type: MessageType.OPEN_SPREADSHEET_EDITOR,
        requestId: "s1",
        csv: "",
        meta: null,
        format: "xlsx",
        filePath: "./sheet.xlsx",
      },
      ctx,
    );
    panel.simulateMessage({
      type: MessageType.SPREADSHEET_PANEL_SAVE,
      requestId: "s1",
      csv: "flattened preview that must not be persisted",
      meta: null,
      icBase64: "changed-bytes",
    });

    // Detached panel Save stages bytes back into the owning container. The
    // container/main Save performs the acknowledged disk write.
    expect(writeSpy).not.toHaveBeenCalled();
    expect(ctx.sent).toEqual([
      expect.objectContaining({
        type: MessageType.SPREADSHEET_SAVED,
        requestId: "s1",
        format: "xlsx",
        icBase64: "changed-bytes",
      }),
    ]);
  });

  it("does not invoke the xlsx bridge for a CSV panel", async () => {
    const panel = makeMockPanel();
    jest
      .spyOn(vscode.window, "createWebviewPanel")
      .mockReturnValue(panel as never);
    const readSpy = jest.spyOn(xlsxHost, "readXlsxAsIcBase64");
    const writeSpy = jest.spyOn(xlsxHost, "writeIcBase64AsXlsx");
    const router = makeRouter();
    const ctx = buildTestContext();
    registerSpreadsheetHandlers(router as never, mockExtContext);

    await router.dispatch(
      MessageType.OPEN_SPREADSHEET_EDITOR,
      {
        type: MessageType.OPEN_SPREADSHEET_EDITOR,
        requestId: "s1",
        csv: "a,b\n1,2",
        meta: null,
        filePath: "./sheet.csv",
      },
      ctx,
    );
    panel.simulateMessage({
      type: MessageType.SPREADSHEET_PANEL_SAVE,
      requestId: "s1",
      csv: "x,y\n3,4",
      meta: null,
    });

    expect(readSpy).not.toHaveBeenCalled();
    expect(writeSpy).not.toHaveBeenCalled();
  });
});

describe("handleOpenSpreadsheetEditor — engine unavailable", () => {
  beforeEach(() => jest.restoreAllMocks());

  it("shows the dismissible engine-unavailable error", async () => {
    jest.spyOn(xlsxHost, "readXlsxAsIcBase64").mockImplementation(() => {
      throw new xlsxHost.XlsxEngineUnavailableError(
        new Error("Cannot load wasm"),
      );
    });
    const showError = jest
      .spyOn(vscode.window, "showErrorMessage")
      .mockResolvedValue(undefined as never);
    const router = makeRouter();
    registerSpreadsheetHandlers(router as never, makeExtContext());

    await router.dispatch(
      MessageType.OPEN_SPREADSHEET_EDITOR,
      {
        type: MessageType.OPEN_SPREADSHEET_EDITOR,
        requestId: "s1",
        csv: "",
        meta: null,
        format: "xlsx",
        filePath: "./sheet.xlsx",
      },
      buildTestContext(),
    );

    expect(showError).toHaveBeenCalledWith(
      expect.stringMatching(/Excel engine could not be loaded/i),
      "OK",
      "Don't show again",
    );
  });
});
