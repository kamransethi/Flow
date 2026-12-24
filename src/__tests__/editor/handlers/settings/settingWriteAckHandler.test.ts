import * as vscode from "vscode";
import { writeSettingAndAck } from "../../../../editor/handlers/settings/settingWriteAckHandler";
import { MessageType } from "../../../../shared/messageTypes";

describe("writeSettingAndAck", () => {
  it("normalizes the prefixed key before writing but acks the sender's key", async () => {
    const update = jest.fn().mockResolvedValue(undefined);
    (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
      get: jest.fn(),
      update,
    });
    const post = jest.fn();

    await writeSettingAndAck(
      "flow.themeOverride",
      "dark",
      ["themeOverride"],
      post,
    );

    expect(update).toHaveBeenCalledWith(
      "themeOverride",
      "dark",
      vscode.ConfigurationTarget.Global,
    );
    expect(post).toHaveBeenCalledWith({
      type: MessageType.SETTINGS_UPDATE_RESULT,
      key: "flow.themeOverride",
      ok: true,
    });
  });

  it("acks a non-string key as a failure without writing", async () => {
    const post = jest.fn();
    await writeSettingAndAck(undefined, 1, ["themeOverride"], post);
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ ok: false }));
  });
});
