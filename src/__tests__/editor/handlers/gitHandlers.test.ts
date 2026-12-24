/**
 * Tests for gitHandlers.ts — covers registerGitHandlers.
 *
 * The handlers interact with the vscode.git extension API and with
 * child_process.execFile.  All external I/O is mocked.
 */

import * as vscode from "vscode";
import * as childProcess from "child_process";
import { registerGitHandlers } from "../../../editor/handlers/gitHandlers";
import { MessageType } from "../../../shared/messageTypes";
import { getOutputChannel } from "../../../core/logger";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

// Mock child_process so git commands never run
jest.mock("child_process", () => ({
  execFile: jest.fn(
    (
      _cmd: string,
      _args: string[],
      _opts: unknown,
      cb: (err: null, stdout: string) => void,
    ) => {
      cb(null, "abc1234 commit msg\n");
    },
  ),
}));

beforeEach(() => jest.clearAllMocks());

// ── registration ─────────────────────────────────────────────────────────────

describe("registerGitHandlers", () => {
  it("registers GET_GIT_HISTORY handler", () => {
    const router = makeRouter();
    registerGitHandlers(router as never);
    expect(router.handlers.has(MessageType.GET_GIT_HISTORY)).toBe(true);
  });

  it("registers GET_GIT_DIFF handler", () => {
    const router = makeRouter();
    registerGitHandlers(router as never);
    expect(router.handlers.has(MessageType.GET_GIT_DIFF)).toBe(true);
  });

  it("registers GET_WORKING_DIFF handler", () => {
    const router = makeRouter();
    registerGitHandlers(router as never);
    expect(router.handlers.has(MessageType.GET_WORKING_DIFF)).toBe(true);
  });
});

// ── handleGetGitHistory ───────────────────────────────────────────────────────

describe("handleGetGitHistory — no git extension", () => {
  it("posts GIT_HISTORY_RESULT with empty commits when git extension is absent", async () => {
    // Default extensions mock returns undefined (no git extension)
    jest.spyOn(vscode.extensions, "getExtension").mockReturnValue(undefined);

    const router = makeRouter();
    registerGitHandlers(router as never);
    const ctx = buildTestContext();

    // dispatch awaits the handler; postMessage is called before the handler returns
    await router.dispatch(
      MessageType.GET_GIT_HISTORY,
      { type: MessageType.GET_GIT_HISTORY },
      ctx,
    );

    expect(ctx.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.GIT_HISTORY_RESULT,
        commits: [],
      }),
    );
  });
});

describe("handleGetGitHistory — with git extension", () => {
  it("posts GIT_HISTORY_RESULT with mapped commit data", async () => {
    const mockRepo = {
      rootUri: { fsPath: "/workspace" },
      log: jest.fn().mockResolvedValue([
        {
          hash: "abc1234567890",
          message: "Initial commit\nExtra detail",
          commitDate: "2024-01-15T10:00:00Z",
          authorName: "Dev User",
        },
      ]),
    };
    const mockGitExt = {
      isActive: true,
      exports: {
        getAPI: () => ({ repositories: [mockRepo] }),
      },
    };
    jest
      .spyOn(vscode.extensions, "getExtension")
      .mockReturnValue(mockGitExt as any);

    const router = makeRouter();
    registerGitHandlers(router as never);
    const ctx = buildTestContext({
      document: {
        uri: vscode.Uri.file("/workspace/notes.md") as any,
        getText: jest.fn(() => "# Notes"),
        languageId: "markdown",
        fileName: "/workspace/notes.md",
        lineCount: 1,
        lineAt: jest.fn(),
        positionAt: jest.fn(),
      } as any,
    });

    await router.dispatch(
      MessageType.GET_GIT_HISTORY,
      { type: MessageType.GET_GIT_HISTORY },
      ctx,
    );

    const [msg] = ctx.sent as any[];
    expect(msg.type).toBe(MessageType.GIT_HISTORY_RESULT);
    expect(msg.commits).toHaveLength(1);
    expect(msg.commits[0].hash).toBe("abc1234567890");
    expect(msg.commits[0].message).toBe("Initial commit");
    expect(msg.commits[0].author).toBe("Dev User");
  });
});

// ── handleGetWorkingDiff ──────────────────────────────────────────────────────

describe("handleGetWorkingDiff", () => {
  it("posts WORKING_DIFF_RESULT with document content as modified", async () => {
    // No git extension — original will be empty string
    jest.spyOn(vscode.extensions, "getExtension").mockReturnValue(undefined);

    const router = makeRouter();
    registerGitHandlers(router as never);
    const ctx = buildTestContext({
      document: {
        uri: vscode.Uri.file("/workspace/doc.md") as any,
        getText: jest.fn(() => "# Current content"),
        languageId: "markdown",
        fileName: "/workspace/doc.md",
        lineCount: 1,
        lineAt: jest.fn(),
        positionAt: jest.fn(),
      } as any,
    });

    await router.dispatch(
      MessageType.GET_WORKING_DIFF,
      { type: MessageType.GET_WORKING_DIFF },
      ctx,
    );

    expect(ctx.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.WORKING_DIFF_RESULT,
        modified: "# Current content",
      }),
    );
  });
});

describe("handleGetGitDiff — git command failure", () => {
  it("logs a warning and posts an empty diff with an error message", async () => {
    (childProcess.execFile as unknown as jest.Mock).mockImplementationOnce(
      (_cmd, _args, _opts, cb) => cb(new Error("git show failed")),
    );

    const router = makeRouter();
    registerGitHandlers(router as never);
    const ctx = buildTestContext();

    await router.dispatch(
      MessageType.GET_GIT_DIFF,
      { type: MessageType.GET_GIT_DIFF, commitHash: "abc1234" },
      ctx,
    );

    expect(getOutputChannel().appendLine).toHaveBeenCalledWith(
      expect.stringContaining("[Flow][Git]"),
    );
    expect(ctx.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.GIT_DIFF_RESULT,
        error: expect.stringContaining("git show failed"),
      }),
    );
  });
});
