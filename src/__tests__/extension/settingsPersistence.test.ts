import * as vscode from "vscode";
import packageJson from "../../../package.json";
import {
  SETTING_KEYS,
  handleSettingsMessage,
} from "../../editor/SettingsPanel";
import { MessageType } from "../../shared/messageTypes";

describe("Settings persistence coverage", () => {
  let mockConfig: { get: jest.Mock; update: jest.Mock; inspect: jest.Mock };
  let panel: { webview: { postMessage: jest.Mock } };

  beforeEach(() => {
    jest.clearAllMocks();

    mockConfig = {
      get: jest.fn((_key: string, defaultValue?: unknown) => defaultValue),
      update: jest.fn().mockResolvedValue(undefined),
      inspect: jest.fn().mockReturnValue(undefined),
    };

    (vscode.workspace.getConfiguration as jest.Mock) = jest
      .fn()
      .mockReturnValue(mockConfig);

    panel = {
      webview: {
        postMessage: jest.fn(),
      },
    };
  });

  test("all SettingsPanel keys are registered in package.json configuration", () => {
    const properties = packageJson.contributes?.configuration?.properties ?? {};
    const registeredKeys = Object.keys(properties)
      .filter((key) => key.startsWith("flow."))
      .map((key) => key.replace(/^flow\./, ""));

    const missingKeys = SETTING_KEYS.filter(
      (key) => !registeredKeys.includes(key),
    );

    expect(missingKeys).toEqual([]);
    expect(registeredKeys).toEqual(expect.arrayContaining(SETTING_KEYS));
  });

  test("GET_ALL_SETTINGS loads every known setting key", async () => {
    await handleSettingsMessage(
      { type: MessageType.SETTINGS_GET_ALL },
      panel as any,
    );

    expect(vscode.workspace.getConfiguration).toHaveBeenCalledWith("flow");
    expect(mockConfig.get).toHaveBeenCalledTimes(SETTING_KEYS.length);

    const loadedKeys = mockConfig.get.mock.calls.map((call) => call[0]);
    expect(loadedKeys).toEqual(expect.arrayContaining(SETTING_KEYS));

    expect(panel.webview.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.SETTINGS_ALL_DATA,
      }),
    );

    const posted = panel.webview.postMessage.mock.calls[0][0];
    expect(posted.settings).toBeDefined();
    expect(Object.keys(posted.settings)).toEqual(
      expect.arrayContaining(SETTING_KEYS),
    );
  });

  test.each(SETTING_KEYS)(
    "UPDATE_SETTING persists setting key %s",
    async (key) => {
      const value =
        key.includes("enabled") || key === "showSelectionToolbar"
          ? false
          : "test-value";

      await handleSettingsMessage(
        { type: MessageType.UPDATE_SETTING, key, value },
        panel as any,
      );

      expect(vscode.workspace.getConfiguration).toHaveBeenCalledWith("flow");
      expect(mockConfig.update).toHaveBeenCalledWith(
        key,
        value,
        vscode.ConfigurationTarget.Global,
      );
    },
  );

  // Spec 105: SETTING_KEYS (= SETTINGS_PANEL_KEYS) is now the single
  // allowlist both SettingsPanel.ts's own guard and
  // updateExtensionConfigValue()'s SETTINGS_REGISTRY check validate against
  // — a key outside it must never reach vscode.workspace.getConfiguration.
  test("UPDATE_SETTING silently ignores a key outside SETTING_KEYS", async () => {
    await handleSettingsMessage(
      { type: MessageType.UPDATE_SETTING, key: "notARealSetting", value: 1 },
      panel as any,
    );

    expect(mockConfig.update).not.toHaveBeenCalled();
  });
});
