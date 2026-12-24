/** Spec 203 FR-004: review comment author setting and Use Git name action. */
import * as vscode from "vscode";
import {
  coreSettingsHandlers,
  readGitUserName,
} from "../../../../editor/handlers/settings/coreSettingsHandler";
import { MessageType } from "../../../../shared/messageTypes";
import { SETTINGS_REGISTRY } from "../../../../config/settingsRegistry";
import { makePanel } from "./settingsHandlerTestUtils";

jest.mock("../../../../services/uvRuntime", () => ({
  captureProcess: jest.fn(),
}));
import { captureProcess } from "../../../../services/uvRuntime";

const mockCapture = captureProcess as jest.Mock;

afterEach(() => {
  jest.clearAllMocks();
  delete (vscode.workspace as unknown as { workspaceFolders?: unknown })
    .workspaceFolders;
});

describe("review.commentAuthor setting", () => {
  it("is registered as a uiVisible string defaulting to empty", () => {
    const entry = SETTINGS_REGISTRY.find(
      (e) => e.key === "review.commentAuthor",
    );
    expect(entry).toMatchObject({
      configField: "reviewCommentAuthor",
      type: "string",
      default: "",
      uiVisible: true,
    });
  });
});

describe("readGitUserName", () => {
  it("reads the trimmed git user.name", async () => {
    mockCapture.mockResolvedValue({ code: 0, output: "Dana Scully\n" });
    await expect(readGitUserName("/ws")).resolves.toEqual({
      ok: true,
      name: "Dana Scully",
    });
    expect(mockCapture).toHaveBeenCalledWith(
      "git",
      ["-C", "/ws", "config", "user.name"],
      undefined,
      {},
      5000,
    );
  });

  it("treats exit 1 and empty output as unset", async () => {
    mockCapture.mockResolvedValue({ code: 1, output: "" });
    await expect(readGitUserName("/ws")).resolves.toEqual({
      ok: false,
      reason: "unset",
    });
    mockCapture.mockResolvedValue({ code: 0, output: "  \n" });
    await expect(readGitUserName("/ws")).resolves.toEqual({
      ok: false,
      reason: "unset",
    });
  });

  it("treats a missing git binary as failed", async () => {
    mockCapture.mockRejectedValue(new Error("ENOENT"));
    await expect(readGitUserName("/ws")).resolves.toMatchObject({
      ok: false,
      reason: "failed",
    });
  });
});

describe("SETTINGS_USE_GIT_NAME handler", () => {
  function mockWorkspace(root?: string) {
    (
      vscode.workspace as unknown as {
        workspaceFolders?: Array<{ uri: { fsPath: string } }>;
      }
    ).workspaceFolders = root ? [{ uri: { fsPath: root } }] : [];
  }

  it("writes a non-empty git name through the settings update path", async () => {
    mockWorkspace("/ws");
    mockCapture.mockResolvedValue({ code: 0, output: "Dana\n" });
    const update = jest.fn().mockResolvedValue(undefined);
    (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
      get: jest.fn(),
      update,
    });
    const { panel, posted } = makePanel();

    await coreSettingsHandlers[MessageType.SETTINGS_USE_GIT_NAME](
      { type: MessageType.SETTINGS_USE_GIT_NAME, key: "review.commentAuthor" },
      panel,
    );

    expect(update).toHaveBeenCalledWith(
      "review.commentAuthor",
      "Dana",
      vscode.ConfigurationTarget.Global,
    );
    expect(posted).toContainEqual({
      type: MessageType.SETTINGS_UPDATE_RESULT,
      key: "review.commentAuthor",
      ok: true,
    });
  });

  it("leaves the setting unchanged when git reports unset", async () => {
    mockWorkspace("/ws");
    mockCapture.mockResolvedValue({ code: 1, output: "" });
    const update = jest.fn().mockResolvedValue(undefined);
    (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
      get: jest.fn(),
      update,
    });
    const { panel, posted } = makePanel();
    await coreSettingsHandlers[MessageType.SETTINGS_USE_GIT_NAME](
      { type: MessageType.SETTINGS_USE_GIT_NAME, key: "review.commentAuthor" },
      panel,
    );
    expect(update).not.toHaveBeenCalled();
    expect(posted).toEqual([]);
  });

  it("leaves the setting unchanged when git is missing", async () => {
    mockWorkspace("/ws");
    mockCapture.mockRejectedValue(new Error("not found"));
    const update = jest.fn().mockResolvedValue(undefined);
    (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
      get: jest.fn(),
      update,
    });
    const { panel } = makePanel();
    await coreSettingsHandlers[MessageType.SETTINGS_USE_GIT_NAME](
      { type: MessageType.SETTINGS_USE_GIT_NAME, key: "review.commentAuthor" },
      panel,
    );
    expect(update).not.toHaveBeenCalled();
  });

  it("leaves the setting unchanged with no workspace folder", async () => {
    mockWorkspace(undefined);
    const update = jest.fn();
    const { panel } = makePanel();
    await coreSettingsHandlers[MessageType.SETTINGS_USE_GIT_NAME](
      { type: MessageType.SETTINGS_USE_GIT_NAME, key: "review.commentAuthor" },
      panel,
    );
    expect(mockCapture).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });
});
