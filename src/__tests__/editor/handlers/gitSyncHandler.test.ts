/**
 * Tests for gitSyncHandler.ts — the thin router entry for TRIGGER_GIT_SYNC.
 * All orchestration logic itself is tested in gitSyncService tests; this
 * file only verifies the message is routed with the right arguments.
 */

import * as vscode from "vscode";
import { registerGitSyncHandlers } from "../../../editor/handlers/gitSyncHandler";
import { MessageType } from "../../../shared/messageTypes";
import * as gitSyncService from "../../../features/gitSync/gitSyncService";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

beforeEach(() => jest.clearAllMocks());

describe("registerGitSyncHandlers", () => {
  it("registers a TRIGGER_GIT_SYNC handler", () => {
    const router = makeRouter();
    registerGitSyncHandlers(router as never);
    expect(router.handlers.has(MessageType.TRIGGER_GIT_SYNC)).toBe(true);
  });

  it("runs Save to Git with the document and commit message from the message", async () => {
    const spy = jest
      .spyOn(gitSyncService, "runGitSyncWithStatus")
      .mockResolvedValue(undefined);

    const router = makeRouter();
    registerGitSyncHandlers(router as never);
    const ctx = buildTestContext();

    await router.dispatch(
      MessageType.TRIGGER_GIT_SYNC,
      { type: MessageType.TRIGGER_GIT_SYNC, commitMessage: "Fix typo" },
      ctx,
    );

    expect(spy).toHaveBeenCalledWith(ctx.document, "Fix typo");
  });
});

describe("runGitSyncWithStatus", () => {
  it("reports progress and disposes the status-bar spinner when the run ends", async () => {
    jest.restoreAllMocks();
    const dispose = jest.fn();
    const statusSpy = jest
      .spyOn(vscode.window, "setStatusBarMessage")
      .mockReturnValue({ dispose });
    const document = {
      uri: vscode.Uri.file("/repo/notes.md"),
      save: jest.fn(async () => true),
    } as unknown as vscode.TextDocument;

    // No git extension in the test host: the run reports progress, then fails
    // its repository check; the status text must still be disposed.
    await gitSyncService.runGitSyncWithStatus(document, "msg");

    expect(statusSpy).toHaveBeenCalledWith(
      "$(sync~spin) Git: Saving document…",
    );
    expect(dispose).toHaveBeenCalled();
  });
});
