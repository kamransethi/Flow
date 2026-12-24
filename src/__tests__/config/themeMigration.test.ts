import { ConfigurationTarget, workspace } from "vscode";
import { getExtensionConfig } from "../../config/extensionConfig";
import { migrateLegacyThemeSetting } from "../../config/themeMigration";
import { loggingActivator } from "../../features/activation/logging";

const logInfo = jest.fn();
const logWarn = jest.fn();
jest.mock("../../core/logger", () => ({
  logInfo: (...a: unknown[]) => logInfo(...a),
  logWarn: (...a: unknown[]) => logWarn(...a),
  initializeLogger: jest.fn(),
}));
jest.mock("../../features/loggingStatusBar", () => ({
  registerLoggingStatusBar: jest.fn(),
}));

function mockConfig(inspected: Record<string, unknown>) {
  const update = jest.fn().mockResolvedValue(undefined);
  (workspace.getConfiguration as jest.Mock).mockReturnValue({
    get: jest.fn((_k: string, def: unknown) => def),
    inspect: jest.fn((k: string) => inspected[k]),
    update,
  });
  return update;
}

describe("migrateLegacyThemeSetting", () => {
  beforeEach(() => {
    logInfo.mockClear();
    logWarn.mockClear();
  });

  it("copies the legacy global value to theme at global scope and logs once", async () => {
    const update = mockConfig({ themeOverride: { globalValue: "dark" } });
    await migrateLegacyThemeSetting();
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(
      "theme",
      "dark",
      ConfigurationTarget.Global,
    );
    expect(logInfo).toHaveBeenCalledTimes(1);
  });

  it("copies a workspace value at workspace scope", async () => {
    const update = mockConfig({ themeOverride: { workspaceValue: "dark" } });
    await migrateLegacyThemeSetting();
    expect(update).toHaveBeenCalledWith(
      "theme",
      "dark",
      ConfigurationTarget.Workspace,
    );
  });

  it("does nothing when theme is already set", async () => {
    const update = mockConfig({
      theme: { globalValue: "light" },
      themeOverride: { globalValue: "dark" },
    });
    await migrateLegacyThemeSetting();
    expect(update).not.toHaveBeenCalled();
    expect(logInfo).not.toHaveBeenCalled();
  });

  it("never throws when the write fails", async () => {
    const update = mockConfig({ themeOverride: { globalValue: "dark" } });
    update.mockRejectedValue(new Error("read-only"));
    await expect(migrateLegacyThemeSetting()).resolves.toBeUndefined();
    expect(logWarn).toHaveBeenCalledTimes(1);
  });
});

describe("getExtensionConfig theme resolution", () => {
  it("falls back to the legacy themeOverride when theme is unset", () => {
    mockConfig({ themeOverride: { globalValue: "dark" } });
    expect(getExtensionConfig().theme).toBe("dark");
  });

  it("prefers theme over themeOverride", () => {
    mockConfig({
      theme: { globalValue: "light" },
      themeOverride: { globalValue: "dark" },
    });
    expect(getExtensionConfig().theme).toBe("light");
  });

  it("defaults to light", () => {
    mockConfig({});
    expect(getExtensionConfig().theme).toBe("light");
  });
});

describe("loggingActivator", () => {
  it("runs the theme migration on activation", () => {
    const update = mockConfig({ themeOverride: { globalValue: "dark" } });
    loggingActivator.activate({
      extensionContext: { subscriptions: [] } as never,
      subscribe: jest.fn(),
    });
    expect(update).toHaveBeenCalledWith(
      "theme",
      "dark",
      ConfigurationTarget.Global,
    );
  });
});
