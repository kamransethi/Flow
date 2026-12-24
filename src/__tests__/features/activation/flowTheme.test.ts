import * as vscode from "vscode";
import * as extensionConfig from "../../../config/extensionConfig";
import { flowThemeActivator } from "../../../features/activation/flowTheme";
import * as broadcaster from "../../../services/flowThemeBroadcaster";

type ConfigListener = (e: {
  affectsConfiguration: (section: string) => boolean;
}) => void;

function activate(): ConfigListener {
  const on = vscode.workspace.onDidChangeConfiguration as jest.Mock;
  on.mockClear();
  const subscribe = jest.fn();
  flowThemeActivator.activate({
    extensionContext: {} as never,
    subscribe,
  });
  expect(subscribe).toHaveBeenCalledTimes(1);
  return on.mock.calls[0][0] as ConfigListener;
}

const changed = (...keys: string[]) => ({
  affectsConfiguration: (s: string) => keys.map((k) => `flow.${k}`).includes(s),
});

describe("flowThemeActivator", () => {
  let broadcast: jest.SpyInstance;

  beforeEach(() => {
    broadcast = jest
      .spyOn(broadcaster, "broadcastFlowTheme")
      .mockImplementation(() => {});
    jest.spyOn(extensionConfig, "getExtensionConfig").mockReturnValue({
      theme: "dark",
      themePreset: "warm-editorial",
    } as never);
  });
  afterEach(() => jest.restoreAllMocks());

  it("broadcasts the effective theme and preset when `theme` changes", () => {
    activate()(changed("theme"));
    expect(broadcast).toHaveBeenCalledWith("dark", "warm-editorial");
  });

  it("broadcasts when the legacy `themeOverride` changes", () => {
    activate()(changed("themeOverride"));
    expect(broadcast).toHaveBeenCalledWith("dark", "warm-editorial");
  });

  it("broadcasts when `themePreset` changes", () => {
    activate()(changed("themePreset"));
    expect(broadcast).toHaveBeenCalledWith("dark", "warm-editorial");
  });

  it("ignores unrelated settings", () => {
    activate()(changed("fontCode"));
    expect(broadcast).not.toHaveBeenCalled();
  });

  it("broadcasts the evening mode when selected", () => {
    jest.spyOn(extensionConfig, "getExtensionConfig").mockReturnValue({
      theme: "evening",
      themePreset: "flow",
    } as never);
    activate()(changed("theme"));
    expect(broadcast).toHaveBeenCalledWith("evening", "flow");
  });
});
