/** @jest-environment node */
import * as vscode from "vscode";
import * as path from "path";
import * as fs from "fs";
import * as os from "os";
import {
  openWithSystem,
  registerOpenWithSystemCommand,
} from "../../features/openWithSystem";

describe("registerOpenWithSystemCommand", () => {
  it("registers the flow.openWithSystem command", () => {
    const registerCommand = jest
      .spyOn(vscode.commands, "registerCommand")
      .mockReturnValue({ dispose: jest.fn() } as never);
    const context = { subscriptions: [] } as unknown as vscode.ExtensionContext;

    registerOpenWithSystemCommand(context);

    expect(registerCommand).toHaveBeenCalledWith(
      "flow.openWithSystem",
      expect.any(Function),
    );
    expect(context.subscriptions).toHaveLength(1);
    registerCommand.mockRestore();
  });
});

describe("openWithSystem", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "open-with-system-test-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    jest.clearAllMocks();
  });

  it("opens a single file with the OS default application", async () => {
    const filePath = path.join(tmpDir, "report.pdf");
    fs.writeFileSync(filePath, "");
    const openExternal = jest
      .spyOn(vscode.env, "openExternal")
      .mockResolvedValue(true);

    await openWithSystem([vscode.Uri.file(filePath)]);

    expect(openExternal).toHaveBeenCalledTimes(1);
    expect(openExternal).toHaveBeenCalledWith(
      expect.objectContaining({ fsPath: filePath }),
    );
  });

  it("opens each file independently for a multi-select", async () => {
    const filePathA = path.join(tmpDir, "a.txt");
    const filePathB = path.join(tmpDir, "b.txt");
    fs.writeFileSync(filePathA, "");
    fs.writeFileSync(filePathB, "");
    const openExternal = jest
      .spyOn(vscode.env, "openExternal")
      .mockResolvedValue(true);

    await openWithSystem([
      vscode.Uri.file(filePathA),
      vscode.Uri.file(filePathB),
    ]);

    expect(openExternal).toHaveBeenCalledTimes(2);
  });

  it("skips directories without opening or erroring", async () => {
    const openExternal = jest
      .spyOn(vscode.env, "openExternal")
      .mockResolvedValue(true);
    const showErrorMessage = jest
      .spyOn(vscode.window, "showErrorMessage")
      .mockResolvedValue(undefined);

    await openWithSystem([vscode.Uri.file(tmpDir)]);

    expect(openExternal).not.toHaveBeenCalled();
    expect(showErrorMessage).not.toHaveBeenCalled();
  });

  it("shows an error and continues to the next file when one fails to open", async () => {
    const filePathA = path.join(tmpDir, "a.txt");
    const filePathB = path.join(tmpDir, "b.txt");
    fs.writeFileSync(filePathA, "");
    fs.writeFileSync(filePathB, "");
    const openExternal = jest
      .spyOn(vscode.env, "openExternal")
      .mockRejectedValueOnce(new Error("no handler"))
      .mockResolvedValueOnce(true);
    const showErrorMessage = jest
      .spyOn(vscode.window, "showErrorMessage")
      .mockResolvedValue(undefined);

    await openWithSystem([
      vscode.Uri.file(filePathA),
      vscode.Uri.file(filePathB),
    ]);

    expect(openExternal).toHaveBeenCalledTimes(2);
    expect(showErrorMessage).toHaveBeenCalledWith(
      expect.stringContaining(filePathA),
    );
  });
});
