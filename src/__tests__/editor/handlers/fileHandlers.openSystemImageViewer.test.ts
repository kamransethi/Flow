/** @jest-environment node */
import * as vscode from "vscode";
import * as path from "path";
import * as fs from "fs";
import * as os from "os";
import {
  handleOpenSystemImageViewer,
  registerFileHandlers,
} from "../../../editor/handlers/fileHandlers";
import { MessageType } from "../../../shared/messageTypes";
import type { HandlerContext } from "../../../editor/messageRouter";
import { makeRouter } from "../../helpers/testProviderContext";

function makeContext(fsPath: string): HandlerContext {
  return {
    document: { uri: vscode.Uri.file(fsPath) } as any,
    webview: { postMessage: jest.fn() } as any,
    getConfig: jest.fn(),
    createLlmProvider: jest.fn() as any,
  };
}

describe("registerFileHandlers — OPEN_SYSTEM_IMAGE_VIEWER", () => {
  it("registers the handler", () => {
    const router = makeRouter();
    registerFileHandlers(router as never);
    expect(router.handlers.has(MessageType.OPEN_SYSTEM_IMAGE_VIEWER)).toBe(
      true,
    );
  });
});

describe("handleOpenSystemImageViewer", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "system-viewer-test-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    jest.clearAllMocks();
  });

  it("opens the resolved local image with the OS default viewer", async () => {
    const docPath = path.join(tmpDir, "doc.md");
    const imagePath = path.join(tmpDir, "diagram.png");
    fs.writeFileSync(docPath, "");
    fs.writeFileSync(imagePath, "");
    const ctx = makeContext(docPath);
    const openExternal = jest
      .spyOn(vscode.env, "openExternal")
      .mockResolvedValue(true);

    await handleOpenSystemImageViewer(
      { type: MessageType.OPEN_SYSTEM_IMAGE_VIEWER, path: "./diagram.png" },
      ctx,
    );

    expect(openExternal).toHaveBeenCalledWith(
      expect.objectContaining({ fsPath: imagePath }),
    );
  });

  it("shows an error message and does not open anything when the file cannot be resolved", async () => {
    const docPath = path.join(tmpDir, "doc.md");
    fs.writeFileSync(docPath, "");
    const ctx = makeContext(docPath);
    const openExternal = jest
      .spyOn(vscode.env, "openExternal")
      .mockResolvedValue(true);
    const showErrorMessage = jest
      .spyOn(vscode.window, "showErrorMessage")
      .mockResolvedValue(undefined);

    await handleOpenSystemImageViewer(
      { type: MessageType.OPEN_SYSTEM_IMAGE_VIEWER, path: "./missing.png" },
      ctx,
    );

    expect(openExternal).not.toHaveBeenCalled();
    expect(showErrorMessage).toHaveBeenCalledWith(
      expect.stringContaining("missing.png"),
    );
  });
});
