/**
 * Embed card "Save as SVG…/CSV…" (EXPORT_EMBED_FILE): the host asks where to
 * save, next to the document by default, and writes the file.
 */

import * as vscode from "vscode";
import {
  plugin,
  registerEmbedExportHandler,
} from "../../../editor/handlers/embedExportHandler";
import { ALL_HANDLER_PLUGINS } from "../../../editor/handlers";
import { MessageType } from "../../../shared/messageTypes";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

jest.mock("../../../core/logger", () => ({
  logInfo: jest.fn(),
  logWarn: jest.fn(),
  logError: jest.fn(),
}));

const win = vscode.window as unknown as {
  showSaveDialog: jest.Mock;
  showErrorMessage: jest.Mock;
  setStatusBarMessage: jest.Mock;
};
const fsMock = vscode.workspace.fs as unknown as { writeFile: jest.Mock };

async function send(payload: Record<string, unknown>) {
  const router = makeRouter();
  registerEmbedExportHandler(router as never);
  const ctx = buildTestContext();
  await router.dispatch(
    MessageType.EXPORT_EMBED_FILE,
    { type: MessageType.EXPORT_EMBED_FILE, ...payload },
    ctx,
  );
  return ctx;
}

beforeEach(() => {
  jest.clearAllMocks();
  win.showSaveDialog = jest.fn();
  win.showErrorMessage = jest.fn();
  win.setStatusBarMessage = jest.fn(() => ({ dispose: jest.fn() }));
  fsMock.writeFile = jest.fn(async () => undefined);
});

describe("embedExportHandler", () => {
  it("is in the handler barrel and registers EXPORT_EMBED_FILE", () => {
    expect(ALL_HANDLER_PLUGINS).toContain(plugin);
    const router = makeRouter();
    registerEmbedExportHandler(router as never);
    expect(router.handlers.has(MessageType.EXPORT_EMBED_FILE)).toBe(true);
  });

  it("offers the suggested name next to the document and writes the SVG text", async () => {
    const target = vscode.Uri.file("/workspace/process.svg");
    win.showSaveDialog.mockResolvedValue(target);

    await send({
      format: "svg",
      suggestedName: "process.svg",
      data: "<svg></svg>",
    });

    const options = win.showSaveDialog.mock.calls[0][0];
    expect(options.defaultUri.fsPath).toBe("/workspace/process.svg");
    expect(options.filters).toEqual({ SVG: ["svg"] });
    expect(fsMock.writeFile).toHaveBeenCalledTimes(1);
    const [uri, bytes] = fsMock.writeFile.mock.calls[0];
    expect(uri).toBe(target);
    expect(Buffer.from(bytes).toString("utf8")).toBe("<svg></svg>");
    expect(win.setStatusBarMessage).toHaveBeenCalledWith(
      "Saved process.svg",
      expect.any(Number),
    );
  });

  it("decodes PNG data from base64", async () => {
    win.showSaveDialog.mockResolvedValue(vscode.Uri.file("/workspace/a.png"));
    await send({
      format: "png",
      suggestedName: "a.png",
      data: Buffer.from([1, 2, 3]).toString("base64"),
    });
    const bytes = fsMock.writeFile.mock.calls[0][1];
    expect([...Buffer.from(bytes)]).toEqual([1, 2, 3]);
  });

  it("strips folders from the suggested name and adds the extension", async () => {
    win.showSaveDialog.mockResolvedValue(undefined);
    await send({
      format: "csv",
      suggestedName: "../../etc/budget",
      data: "a,b",
    });
    const options = win.showSaveDialog.mock.calls[0][0];
    expect(options.defaultUri.fsPath).toBe("/workspace/budget.csv");
    expect(options.filters).toEqual({ CSV: ["csv"] });
  });

  it("writes a form schema export as a UTF-8 .form file", async () => {
    win.showSaveDialog.mockResolvedValue(
      vscode.Uri.file("/workspace/intake.form"),
    );
    await send({
      format: "form",
      suggestedName: "intake.form",
      data: '{"type":"default","components":[]}',
    });
    const options = win.showSaveDialog.mock.calls[0][0];
    expect(options.defaultUri.fsPath).toBe("/workspace/intake.form");
    expect(options.filters).toEqual({ "Flow Form": ["form"] });
    const [, bytes] = fsMock.writeFile.mock.calls[0];
    expect(Buffer.from(bytes).toString("utf8")).toBe(
      '{"type":"default","components":[]}',
    );
  });

  it("writes nothing when the dialog is cancelled", async () => {
    win.showSaveDialog.mockResolvedValue(undefined);
    await send({ format: "svg", suggestedName: "x.svg", data: "<svg/>" });
    expect(fsMock.writeFile).not.toHaveBeenCalled();
  });

  it("ignores an unknown format or missing data", async () => {
    await send({ format: "exe", suggestedName: "x.exe", data: "MZ" });
    await send({ format: "svg", suggestedName: "x.svg" });
    expect(win.showSaveDialog).not.toHaveBeenCalled();
  });

  it("reports a failed write", async () => {
    win.showSaveDialog.mockResolvedValue(vscode.Uri.file("/workspace/x.svg"));
    fsMock.writeFile.mockRejectedValue(new Error("EACCES"));
    await send({ format: "svg", suggestedName: "x.svg", data: "<svg/>" });
    expect(win.showErrorMessage).toHaveBeenCalledWith(
      expect.stringContaining("EACCES"),
    );
  });
});
