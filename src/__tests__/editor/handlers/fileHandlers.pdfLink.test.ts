/** @jest-environment node */
import * as vscode from "vscode";
import * as path from "path";
import * as fs from "fs";
import * as os from "os";
import { handleOpenFileLink } from "../../../editor/handlers/fileHandlers";
import { openPdfInTab } from "../../../editor/pdf/pdfPanels";
import type { HandlerContext } from "../../../editor/messageRouter";

jest.mock("../../../editor/pdf/pdfPanels", () => ({
  openPdfInTab: jest.fn().mockResolvedValue(undefined),
}));

function makeContext(fsPath: string): HandlerContext {
  return {
    document: { uri: vscode.Uri.file(fsPath) } as any,
    webview: { postMessage: jest.fn() } as any,
    getConfig: jest.fn(),
    createLlmProvider: jest.fn() as any,
  };
}

describe("handleOpenFileLink — PDF target", () => {
  let tmpDir: string;
  let ctx: HandlerContext;
  let pdfPath: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pdf-link-test-"));
    const docPath = path.join(tmpDir, "doc.md");
    fs.writeFileSync(docPath, "");
    pdfPath = path.join(tmpDir, "my report.pdf");
    fs.writeFileSync(pdfPath, "%PDF-1.4");
    ctx = makeContext(docPath);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    jest.clearAllMocks();
  });

  it("opens the PDF in a tab with no page when the link has no fragment", async () => {
    await handleOpenFileLink(
      { type: "OPEN_FILE_LINK", path: "./my%20report.pdf" },
      ctx,
    );
    expect(openPdfInTab).toHaveBeenCalledWith(
      expect.objectContaining({ fsPath: pdfPath }),
      "",
    );
  });

  it("passes #page=N through to the viewer", async () => {
    await handleOpenFileLink(
      { type: "OPEN_FILE_LINK", path: "./my%20report.pdf#page=5" },
      ctx,
    );
    expect(openPdfInTab).toHaveBeenCalledWith(
      expect.objectContaining({ fsPath: pdfPath }),
      "page=5",
    );
  });

  it("handles angle-bracketed hrefs", async () => {
    await handleOpenFileLink(
      { type: "OPEN_FILE_LINK", path: "<./my report.pdf#page=2>" },
      ctx,
    );
    expect(openPdfInTab).toHaveBeenCalledWith(
      expect.objectContaining({ fsPath: pdfPath }),
      "page=2",
    );
  });

  it("warns instead of opening a PDF that does not exist", async () => {
    const warn = jest
      .spyOn(vscode.window, "showWarningMessage")
      .mockResolvedValue(undefined as any);
    await handleOpenFileLink(
      { type: "OPEN_FILE_LINK", path: "./missing.pdf" },
      ctx,
    );
    expect(openPdfInTab).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
  });
});
