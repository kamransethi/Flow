import * as vscode from "vscode";
import { coreSettingsHandlers } from "../../../../editor/handlers/settings/coreSettingsHandler";
import { MessageType } from "../../../../shared/messageTypes";
import { SETTINGS_PANEL_KEYS } from "../../../../config/settingsRegistryKeys";
import { makePanel } from "./settingsHandlerTestUtils";

describe("coreSettingsHandlers", () => {
  it("SETTINGS_GET_ALL replies with every panel setting's current value", async () => {
    (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
      get: (key: string) => `value-of-${key}`,
      inspect: () => undefined,
    });
    const { panel, posted } = makePanel();

    await coreSettingsHandlers[MessageType.SETTINGS_GET_ALL](
      { type: MessageType.SETTINGS_GET_ALL },
      panel,
    );

    const reply = posted[0] as {
      type: string;
      settings: Record<string, unknown>;
    };
    expect(reply.type).toBe(MessageType.SETTINGS_ALL_DATA);
    expect(Object.keys(reply.settings).sort()).toEqual(
      [...SETTINGS_PANEL_KEYS].sort(),
    );
    expect(reply.settings[SETTINGS_PANEL_KEYS[0]]).toBe(
      `value-of-${SETTINGS_PANEL_KEYS[0]}`,
    );
  });

  describe("UPDATE_SETTING acknowledgement", () => {
    function mockConfigUpdate(update: jest.Mock) {
      (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
        get: jest.fn(),
        update,
      });
    }

    it("acks a successful write with ok: true", async () => {
      const update = jest.fn().mockResolvedValue(undefined);
      mockConfigUpdate(update);
      const { panel, posted } = makePanel();

      await coreSettingsHandlers[MessageType.UPDATE_SETTING](
        {
          type: MessageType.UPDATE_SETTING,
          key: "spellCheck.enabled",
          value: false,
        },
        panel,
      );

      expect(update).toHaveBeenCalledWith(
        "spellCheck.enabled",
        false,
        vscode.ConfigurationTarget.Global,
      );
      expect(posted).toEqual([
        {
          type: MessageType.SETTINGS_UPDATE_RESULT,
          key: "spellCheck.enabled",
          ok: true,
        },
      ]);
    });

    it("acks a rejected write with the error message", async () => {
      mockConfigUpdate(
        jest.fn().mockRejectedValue(new Error("read-only file")),
      );
      const { panel, posted } = makePanel();

      await coreSettingsHandlers[MessageType.UPDATE_SETTING](
        {
          type: MessageType.UPDATE_SETTING,
          key: "theme",
          value: "dark",
        },
        panel,
      );

      expect(posted).toEqual([
        {
          type: MessageType.SETTINGS_UPDATE_RESULT,
          key: "theme",
          ok: false,
          error: "read-only file",
        },
      ]);
    });

    // Regression (S-04): the Editor page sent "spellCheckEnabled" and the
    // host dropped it without telling anyone.
    it("acks an unknown key as a failure instead of dropping it silently", async () => {
      const update = jest.fn();
      mockConfigUpdate(update);
      const { panel, posted } = makePanel();

      await coreSettingsHandlers[MessageType.UPDATE_SETTING](
        {
          type: MessageType.UPDATE_SETTING,
          key: "spellCheckEnabled",
          value: true,
        },
        panel,
      );

      expect(update).not.toHaveBeenCalled();
      expect(posted[0]).toMatchObject({
        type: MessageType.SETTINGS_UPDATE_RESULT,
        key: "spellCheckEnabled",
        ok: false,
      });
    });
  });

  describe("workspace overrides", () => {
    afterEach(() => {
      (vscode.workspace as { workspaceFolders: unknown }).workspaceFolders =
        undefined;
    });

    it("SETTINGS_GET_ALL lists the keys a workspace overrides", async () => {
      (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
        get: jest.fn(),
        inspect: (key: string) =>
          key === "chromePath" ? { workspaceValue: "/w/chrome" } : {},
      });
      const { panel, posted } = makePanel();

      await coreSettingsHandlers[MessageType.SETTINGS_GET_ALL](
        { type: MessageType.SETTINGS_GET_ALL },
        panel,
      );

      expect(posted[0]).toMatchObject({
        type: MessageType.SETTINGS_ALL_DATA,
        overrides: { chromePath: "workspace" },
      });
    });

    it("SETTINGS_RESET_WORKSPACE_OVERRIDE clears the workspace value, acks it and sends a fresh snapshot", async () => {
      const update = jest.fn().mockResolvedValue(undefined);
      (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
        get: jest.fn(),
        inspect: () => ({ workspaceValue: "/w/chrome" }),
        update,
      });
      const { panel, posted } = makePanel();

      await coreSettingsHandlers[MessageType.SETTINGS_RESET_WORKSPACE_OVERRIDE](
        {
          type: MessageType.SETTINGS_RESET_WORKSPACE_OVERRIDE,
          key: "chromePath",
        },
        panel,
      );

      expect(update).toHaveBeenCalledWith(
        "chromePath",
        undefined,
        vscode.ConfigurationTarget.Workspace,
      );
      expect(posted.map((m) => (m as { type: string }).type)).toEqual([
        MessageType.SETTINGS_UPDATE_RESULT,
        MessageType.SETTINGS_ALL_DATA,
      ]);
      expect(posted[0]).toMatchObject({ key: "chromePath", ok: true });
    });

    it("SETTINGS_RESET_WORKSPACE_OVERRIDE reports a failed write", async () => {
      (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
        get: jest.fn(),
        inspect: () => ({ workspaceValue: 1 }),
        update: jest.fn().mockRejectedValue(new Error("locked")),
      });
      const { panel, posted } = makePanel();

      await coreSettingsHandlers[MessageType.SETTINGS_RESET_WORKSPACE_OVERRIDE](
        {
          type: MessageType.SETTINGS_RESET_WORKSPACE_OVERRIDE,
          key: "chromePath",
        },
        panel,
      );

      expect(posted[0]).toMatchObject({
        type: MessageType.SETTINGS_UPDATE_RESULT,
        key: "chromePath",
        ok: false,
        error: expect.stringContaining("locked"),
      });
    });

    it("SETTINGS_RESET_WORKSPACE_OVERRIDE rejects a key the panel does not own", async () => {
      const update = jest.fn();
      (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
        get: jest.fn(),
        inspect: () => ({ workspaceValue: 1 }),
        update,
      });
      const { panel, posted } = makePanel();

      await coreSettingsHandlers[MessageType.SETTINGS_RESET_WORKSPACE_OVERRIDE](
        {
          type: MessageType.SETTINGS_RESET_WORKSPACE_OVERRIDE,
          key: "editor.fontSize",
        },
        panel,
      );

      expect(update).not.toHaveBeenCalled();
      expect(posted[0]).toMatchObject({ ok: false, key: "editor.fontSize" });
    });
  });

  describe("SETTINGS_OPEN_NATIVE", () => {
    beforeEach(() => (vscode.commands.executeCommand as jest.Mock).mockClear());

    it("opens the VS Code settings editor filtered to the setting id", async () => {
      const { panel } = makePanel();
      await coreSettingsHandlers[MessageType.SETTINGS_OPEN_NATIVE](
        { type: MessageType.SETTINGS_OPEN_NATIVE, key: "presentationFontSize" },
        panel,
      );
      expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
        "workbench.action.openSettings",
        "@id:flow.presentationFontSize",
      );
    });

    it("accepts a key that already carries the extension prefix", async () => {
      const { panel } = makePanel();
      await coreSettingsHandlers[MessageType.SETTINGS_OPEN_NATIVE](
        {
          type: MessageType.SETTINGS_OPEN_NATIVE,
          key: "flow.spellCheck.userDictionary",
        },
        panel,
      );
      expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
        "workbench.action.openSettings",
        "@id:flow.spellCheck.userDictionary",
      );
    });

    it("ignores keys that are not registry settings", async () => {
      const { panel } = makePanel();
      await coreSettingsHandlers[MessageType.SETTINGS_OPEN_NATIVE](
        { type: MessageType.SETTINGS_OPEN_NATIVE, key: "files.autoSave" },
        panel,
      );
      await coreSettingsHandlers[MessageType.SETTINGS_OPEN_NATIVE](
        { type: MessageType.SETTINGS_OPEN_NATIVE },
        panel,
      );
      expect(vscode.commands.executeCommand).not.toHaveBeenCalled();
    });
  });

  it("SETTINGS_OPEN_FILE reports a missing path instead of opening anything", async () => {
    const { panel } = makePanel();
    await coreSettingsHandlers[MessageType.SETTINGS_OPEN_FILE](
      { type: MessageType.SETTINGS_OPEN_FILE, filePath: "" },
      panel,
    );
    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      "No path configured",
    );
  });
});
