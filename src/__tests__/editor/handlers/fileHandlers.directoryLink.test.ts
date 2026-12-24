/** @jest-environment node */
import * as vscode from "vscode";
import * as path from "path";
import * as fs from "fs";
import * as os from "os";
import { handleOpenFileLink } from "../../../editor/handlers/fileHandlers";
import type { HandlerContext } from "../../../editor/messageRouter";

// VS Code mock is set up by jest config (src/__mocks__/vscode.ts)

function makeContext(fsPath: string): HandlerContext {
  return {
    document: { uri: vscode.Uri.file(fsPath) } as any,
    webview: { postMessage: jest.fn() } as any,
    getConfig: jest.fn(),
    createLlmProvider: jest.fn() as any,
  };
}

describe("handleOpenFileLink — directory target", () => {
  let tmpDir: string;
  let testDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "file-handler-test-"));
    testDir = path.join(tmpDir, "my-folder");
    fs.mkdirSync(testDir);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    jest.clearAllMocks();
  });

  it("calls revealInExplorer and shows status bar message when target is a directory", async () => {
    const docPath = path.join(tmpDir, "doc.md");
    fs.writeFileSync(docPath, "");
    const ctx = makeContext(docPath);
    const executeCommand = jest
      .spyOn(vscode.commands, "executeCommand")
      .mockResolvedValue(undefined);
    const setStatusBarMessage = jest
      .spyOn(vscode.window, "setStatusBarMessage")
      .mockReturnValue({ dispose: jest.fn() } as any);

    await handleOpenFileLink(
      { type: "OPEN_FILE_LINK", path: "./my-folder" },
      ctx,
    );

    expect(executeCommand).toHaveBeenCalledWith(
      "revealInExplorer",
      expect.objectContaining({ fsPath: testDir }),
    );
    expect(setStatusBarMessage).toHaveBeenCalledWith(
      "$(folder) Folder revealed: my-folder",
      2000,
    );
  });

  it("does NOT call revealInExplorer when target is a regular file", async () => {
    const docPath = path.join(tmpDir, "doc.md");
    const targetFile = path.join(tmpDir, "target.md");
    fs.writeFileSync(docPath, "");
    fs.writeFileSync(targetFile, "# Hello");
    const ctx = makeContext(docPath);
    const executeCommand = jest
      .spyOn(vscode.commands, "executeCommand")
      .mockResolvedValue(undefined);
    jest
      .spyOn(vscode.workspace, "openTextDocument")
      .mockResolvedValue({ uri: vscode.Uri.file(targetFile) } as any);
    jest
      .spyOn(vscode.window, "showTextDocument")
      .mockResolvedValue(undefined as any);

    await handleOpenFileLink(
      { type: "OPEN_FILE_LINK", path: "./target.md" },
      ctx,
    );

    expect(executeCommand).not.toHaveBeenCalledWith(
      "revealInExplorer",
      expect.anything(),
    );
  });
});
