/**
 * Tests for handleResolveDroppedFile — the host-side handler behind
 * FileSearchPicker's VS Code Explorer drop target (see
 * components/FileSearchPicker.ts). Also re-verifies handleFileLinkDrop
 * (the whole-editor drop target) still behaves correctly after both were
 * refactored to share `resolveLocalFileToRelativeLink`.
 */
import * as vscode from "vscode";
import {
  handleResolveDroppedFile,
  handleFileLinkDrop,
  registerFileHandlers,
} from "../../../editor/handlers/fileHandlers";
import { MessageType } from "../../../shared/messageTypes";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

beforeEach(() => jest.clearAllMocks());

describe("registerFileHandlers", () => {
  it("registers RESOLVE_DROPPED_FILE handler", () => {
    const router = makeRouter();
    registerFileHandlers(router as never);
    expect(router.handlers.has(MessageType.RESOLVE_DROPPED_FILE)).toBe(true);
  });
});

describe("handleResolveDroppedFile — file already inside the workspace", () => {
  it("posts DROPPED_FILE_RESOLVED with a path relative to the document, unchanged in place", async () => {
    jest.spyOn(vscode.workspace, "getWorkspaceFolder").mockReturnValue({
      uri: vscode.Uri.file("/workspace"),
      name: "ws",
      index: 0,
    } as any);

    const ctx = buildTestContext({
      document: {
        uri: vscode.Uri.file("/workspace/sub/doc.md") as any,
        getText: jest.fn(() => ""),
        languageId: "markdown",
        fileName: "/workspace/sub/doc.md",
        lineCount: 1,
        lineAt: jest.fn(),
        positionAt: jest.fn(),
      } as any,
    });

    const copy = jest.spyOn(vscode.workspace.fs as any, "copy");

    await handleResolveDroppedFile(
      {
        type: MessageType.RESOLVE_DROPPED_FILE,
        sourcePath: "/workspace/notes.md",
        fileName: "notes.md",
        requestId: 7,
      },
      ctx,
    );

    expect(copy).not.toHaveBeenCalled();
    expect(ctx.sent).toEqual([
      {
        type: MessageType.DROPPED_FILE_RESOLVED,
        filename: "notes.md",
        path: "../notes.md",
        suggestedText: "Notes (.md)",
        requestId: 7,
      },
    ]);
  });
});

describe("handleResolveDroppedFile — file outside the workspace", () => {
  it("copies the file into the media folder and resolves the path to the copy", async () => {
    jest.spyOn(vscode.workspace, "getWorkspaceFolder").mockReturnValue({
      uri: vscode.Uri.file("/workspace"),
      name: "ws",
      index: 0,
    } as any);

    const ctx = buildTestContext({
      document: {
        uri: vscode.Uri.file("/workspace/doc.md") as any,
        getText: jest.fn(() => ""),
        languageId: "markdown",
        fileName: "/workspace/doc.md",
        lineCount: 1,
        lineAt: jest.fn(),
        positionAt: jest.fn(),
      } as any,
    });

    const copy = jest
      .spyOn(vscode.workspace.fs as any, "copy")
      .mockResolvedValue(undefined);

    await handleResolveDroppedFile(
      {
        type: MessageType.RESOLVE_DROPPED_FILE,
        sourcePath: "/outside/photo.png",
        fileName: "photo.png",
        requestId: 3,
      },
      ctx,
    );

    expect(copy).toHaveBeenCalled();
    const [result] = ctx.sent as any[];
    expect(result.type).toBe(MessageType.DROPPED_FILE_RESOLVED);
    expect(result.filename).toBe("photo.png");
    expect(result.requestId).toBe(3);
    // Copied into the default "relativeToDocument" media folder, not linked
    // directly to the original outside-workspace path.
    expect(result.path).toBe("./media/photo.png");
  });

  it("shows an error and posts nothing when the copy fails", async () => {
    jest.spyOn(vscode.workspace, "getWorkspaceFolder").mockReturnValue({
      uri: vscode.Uri.file("/workspace"),
      name: "ws",
      index: 0,
    } as any);
    jest
      .spyOn(vscode.workspace.fs as any, "copy")
      .mockRejectedValue(new Error("disk full"));
    const showErrorMessage = jest.spyOn(vscode.window, "showErrorMessage");

    const ctx = buildTestContext({
      document: {
        uri: vscode.Uri.file("/workspace/doc.md") as any,
        getText: jest.fn(() => ""),
        languageId: "markdown",
        fileName: "/workspace/doc.md",
        lineCount: 1,
        lineAt: jest.fn(),
        positionAt: jest.fn(),
      } as any,
    });

    await handleResolveDroppedFile(
      {
        type: MessageType.RESOLVE_DROPPED_FILE,
        sourcePath: "/outside/photo.png",
        fileName: "photo.png",
        requestId: 1,
      },
      ctx,
    );

    expect(showErrorMessage).toHaveBeenCalledWith(
      expect.stringContaining("Failed to link dropped file"),
    );
    expect(ctx.sent).toEqual([]);
  });
});

describe("handleResolveDroppedFile — missing sourcePath", () => {
  it("shows an error and does not post a message", async () => {
    const showErrorMessage = jest.spyOn(vscode.window, "showErrorMessage");
    const ctx = buildTestContext();

    await handleResolveDroppedFile(
      {
        type: MessageType.RESOLVE_DROPPED_FILE,
        sourcePath: "",
        fileName: "",
        requestId: 1,
      },
      ctx,
    );

    expect(showErrorMessage).toHaveBeenCalledWith(
      "Could not determine the dropped file path.",
    );
    expect(ctx.sent).toEqual([]);
  });
});

describe("handleFileLinkDrop — regression after resolveLocalFileToRelativeLink extraction", () => {
  it("posts INSERT_FILE_LINK with a relative path and insertPosition for an in-workspace file", async () => {
    jest.spyOn(vscode.workspace, "getWorkspaceFolder").mockReturnValue({
      uri: vscode.Uri.file("/workspace"),
      name: "ws",
      index: 0,
    } as any);

    const ctx = buildTestContext({
      document: {
        uri: vscode.Uri.file("/workspace/sub/doc.md") as any,
        getText: jest.fn(() => ""),
        languageId: "markdown",
        fileName: "/workspace/sub/doc.md",
        lineCount: 1,
        lineAt: jest.fn(),
        positionAt: jest.fn(),
      } as any,
    });

    await handleFileLinkDrop(
      {
        type: MessageType.HANDLE_FILE_LINK_DROP,
        sourcePath: "/workspace/notes.md",
        fileName: "notes.md",
        insertPosition: 42,
      },
      ctx,
    );

    expect(ctx.sent).toEqual([
      {
        type: MessageType.INSERT_FILE_LINK,
        relativePath: "../notes.md",
        text: "Notes (.md)",
        insertPosition: 42,
      },
    ]);
  });
});
