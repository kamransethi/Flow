import { ConfigurationTarget, workspace } from "vscode";
import { getExtensionConfig } from "../../config/extensionConfig";
import { migrateLegacyAiSettings } from "../../config/aiConnectionMigration";

const logInfo = jest.fn();
const logWarn = jest.fn();
jest.mock("../../core/logger", () => ({
  logInfo: (...a: unknown[]) => logInfo(...a),
  logWarn: (...a: unknown[]) => logWarn(...a),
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

describe("migrateLegacyAiSettings", () => {
  beforeEach(() => {
    logInfo.mockClear();
    logWarn.mockClear();
  });

  it("copies GitHub Copilot to ideAgent and aiModel to ideAgentModel", async () => {
    const update = mockConfig({
      llmProvider: { globalValue: "GitHub Copilot" },
      aiModel: { globalValue: "gpt-4.1" },
    });
    await migrateLegacyAiSettings();
    expect(update).toHaveBeenCalledWith(
      "aiConnection",
      "ideAgent",
      ConfigurationTarget.Global,
    );
    expect(update).toHaveBeenCalledWith(
      "ideAgentModel",
      "gpt-4.1",
      ConfigurationTarget.Global,
    );
    expect(logInfo).toHaveBeenCalledTimes(2);
  });

  it("copies a workspace Ollama value at workspace scope", async () => {
    const update = mockConfig({ llmProvider: { workspaceValue: "Ollama" } });
    await migrateLegacyAiSettings();
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(
      "aiConnection",
      "ollama",
      ConfigurationTarget.Workspace,
    );
  });

  it("never overwrites an explicit aiConnection", async () => {
    const update = mockConfig({
      aiConnection: { globalValue: "disabled" },
      llmProvider: { globalValue: "Ollama" },
    });
    await migrateLegacyAiSettings();
    expect(update).not.toHaveBeenCalled();
  });

  it("logs and swallows a failed write", async () => {
    const update = mockConfig({ llmProvider: { globalValue: "Ollama" } });
    update.mockRejectedValueOnce(new Error("read-only"));
    await expect(migrateLegacyAiSettings()).resolves.toBeUndefined();
    expect(logWarn).toHaveBeenCalledWith(
      "[Flow][Settings]",
      expect.stringContaining("read-only"),
    );
  });

  it("getExtensionConfig reads the legacy value before the copy lands", () => {
    mockConfig({
      llmProvider: { globalValue: "GitHub Copilot" },
      aiModel: { globalValue: "gpt-4o" },
    });
    const cfg = getExtensionConfig();
    expect(cfg.aiConnection).toBe("ideAgent");
    expect(cfg.ideAgentModel).toBe("gpt-4o");
  });
});
