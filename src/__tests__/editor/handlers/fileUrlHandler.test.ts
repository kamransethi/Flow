/**
 * Tests for fileUrlHandler.ts — covers registerFileUrlHandler.
 */

import * as vscode from "vscode";
import { registerFileUrlHandler } from "../../../editor/handlers/fileUrlHandler";
import { MessageType } from "../../../shared/messageTypes";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

// Mock the gitUtils module so we never run real git commands
jest.mock("../../../features/gitUtils", () => ({
  getRepositoryFileUrl: jest.fn(),
}));

import { getRepositoryFileUrl } from "../../../features/gitUtils";

describe("registerFileUrlHandler", () => {
  it("registers GET_FILE_URL handler", () => {
    const router = makeRouter();
    registerFileUrlHandler(router as never);
    expect(router.handlers.has(MessageType.GET_FILE_URL)).toBe(true);
  });
});

describe("handleGetFileUrl — no workspace folder", () => {
  beforeEach(() => jest.clearAllMocks());

  it("still resolves the URL via git when the file is outside every open workspace folder", async () => {
    jest
      .spyOn(vscode.workspace, "getWorkspaceFolder")
      .mockReturnValue(undefined);
    (getRepositoryFileUrl as jest.Mock).mockResolvedValue(
      "https://github.com/org/repo/blob/main/file.md",
    );

    const router = makeRouter();
    registerFileUrlHandler(router as never);
    const ctx = buildTestContext();

    await router.dispatch(
      MessageType.GET_FILE_URL,
      {
        type: MessageType.GET_FILE_URL,
        fileUri: vscode.Uri.file("/parent-repo/docs/file.md").toString(),
      },
      ctx,
    );

    expect(getRepositoryFileUrl).toHaveBeenCalledWith(
      expect.anything(),
      undefined,
    );
    expect(ctx.sent).toEqual([
      expect.objectContaining({
        type: MessageType.FILE_URL_READY,
        url: "https://github.com/org/repo/blob/main/file.md",
        error: undefined,
      }),
    ]);
  });

  it("reports the git failure (not a workspace error) when no repository is found", async () => {
    jest
      .spyOn(vscode.workspace, "getWorkspaceFolder")
      .mockReturnValue(undefined);
    (getRepositoryFileUrl as jest.Mock).mockResolvedValue(null);

    const router = makeRouter();
    registerFileUrlHandler(router as never);
    const ctx = buildTestContext();

    await router.dispatch(
      MessageType.GET_FILE_URL,
      {
        type: MessageType.GET_FILE_URL,
        fileUri: vscode.Uri.file("/tmp/file.md").toString(),
      },
      ctx,
    );

    expect(ctx.sent).toEqual([
      expect.objectContaining({
        url: undefined,
        error: expect.stringContaining("Unable to generate file URL"),
      }),
    ]);
  });

  it("rejects non-file URIs without calling git", async () => {
    jest
      .spyOn(vscode.Uri, "parse")
      .mockReturnValue({ scheme: "untitled" } as vscode.Uri);
    const router = makeRouter();
    registerFileUrlHandler(router as never);
    const ctx = buildTestContext();

    await router.dispatch(
      MessageType.GET_FILE_URL,
      { type: MessageType.GET_FILE_URL, fileUri: "untitled:Untitled-1" },
      ctx,
    );

    expect(getRepositoryFileUrl).not.toHaveBeenCalled();
    expect(ctx.sent).toEqual([
      expect.objectContaining({
        url: undefined,
        error: expect.stringContaining("not saved on disk"),
      }),
    ]);
  });
});

describe("handleGetFileUrl — with workspace folder", () => {
  beforeEach(() => jest.clearAllMocks());

  it("posts FILE_URL_READY with the URL from gitUtils when resolved", async () => {
    const mockFolder = {
      uri: vscode.Uri.file("/workspace"),
      name: "ws",
      index: 0,
    };
    jest
      .spyOn(vscode.workspace, "getWorkspaceFolder")
      .mockReturnValue(mockFolder as any);
    (getRepositoryFileUrl as jest.Mock).mockResolvedValue(
      "https://github.com/org/repo/blob/main/file.md",
    );

    const router = makeRouter();
    registerFileUrlHandler(router as never);
    const ctx = buildTestContext();

    await router.dispatch(
      MessageType.GET_FILE_URL,
      { type: MessageType.GET_FILE_URL },
      ctx,
    );

    expect(ctx.sent).toEqual([
      expect.objectContaining({
        type: MessageType.FILE_URL_READY,
        url: "https://github.com/org/repo/blob/main/file.md",
        error: undefined,
      }),
    ]);
  });

  it("posts FILE_URL_READY with error message when gitUtils returns null", async () => {
    const mockFolder = {
      uri: vscode.Uri.file("/workspace"),
      name: "ws",
      index: 0,
    };
    jest
      .spyOn(vscode.workspace, "getWorkspaceFolder")
      .mockReturnValue(mockFolder as any);
    (getRepositoryFileUrl as jest.Mock).mockResolvedValue(null);

    const router = makeRouter();
    registerFileUrlHandler(router as never);
    const ctx = buildTestContext();

    await router.dispatch(
      MessageType.GET_FILE_URL,
      { type: MessageType.GET_FILE_URL },
      ctx,
    );

    expect(ctx.sent).toEqual([
      expect.objectContaining({
        type: MessageType.FILE_URL_READY,
        url: undefined,
        error: expect.stringContaining("Unable to generate file URL"),
      }),
    ]);
  });
});
