/** Spec 231 D5: dedicated Flow Sheets identity setting and Use Git name helper. */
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

function mockWorkspace(root?: string) {
  (
    vscode.workspace as unknown as {
      workspaceFolders?: Array<{ uri: { fsPath: string } }>;
    }
  ).workspaceFolders = root ? [{ uri: { fsPath: root } }] : [];
}

describe("sheet.identity setting", () => {
  it("is a uiVisible string defaulting to empty", () => {
    const entry = SETTINGS_REGISTRY.find((e) => e.key === "sheet.identity");
    expect(entry).toMatchObject({
      configField: "sheetIdentity",
      type: "string",
      default: "",
      uiVisible: true,
    });
  });

  it("Use Git name writes the sheet identity when invoked from the sheet row", async () => {
    mockWorkspace("/ws");
    mockCapture.mockResolvedValue({ code: 0, output: "Dana\n" });
    const update = jest.fn().mockResolvedValue(undefined);
    (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
      get: jest.fn(),
      update,
    });
    const { panel } = makePanel();
    await coreSettingsHandlers[MessageType.SETTINGS_USE_GIT_NAME](
      {
        type: MessageType.SETTINGS_USE_GIT_NAME,
        key: "sheet.identity.useGitName",
      },
      panel,
    );
    expect(update).toHaveBeenCalledWith(
      "sheet.identity",
      "Dana",
      vscode.ConfigurationTarget.Global,
    );
  });

  it("keeps the review comment author helper on its own setting", async () => {
    mockWorkspace("/ws");
    mockCapture.mockResolvedValue({ code: 0, output: "Dana\n" });
    const update = jest.fn().mockResolvedValue(undefined);
    (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
      get: jest.fn(),
      update,
    });
    const { panel } = makePanel();
    await coreSettingsHandlers[MessageType.SETTINGS_USE_GIT_NAME](
      {
        type: MessageType.SETTINGS_USE_GIT_NAME,
        key: "review.commentAuthor.useGitName",
      },
      panel,
    );
    expect(update).toHaveBeenCalledWith(
      "review.commentAuthor",
      "Dana",
      vscode.ConfigurationTarget.Global,
    );
  });

  it("reads the trimmed git user.name through the existing helper", async () => {
    mockCapture.mockResolvedValue({ code: 0, output: "Dana Scully\n" });
    await expect(readGitUserName("/ws")).resolves.toEqual({
      ok: true,
      name: "Dana Scully",
    });
  });
});
