jest.mock("../../../../features/llm/providerAvailability", () => ({
  isOllamaAvailable: jest.fn(async () => true),
}));
jest.mock("../../../../services/hostAgent", () => ({
  detectHostAgent: jest.fn(async () => "clipboard"),
  HOST_AGENT_LABELS: {
    vscodeChat: "VS Code Chat",
    clipboard: "Clipboard",
  },
}));

import * as vscode from "vscode";
import { llmSettingsHandlers } from "../../../../editor/handlers/settings/llmSettingsHandler";
import { isOllamaAvailable } from "../../../../features/llm/providerAvailability";
import { MessageType } from "../../../../shared/messageTypes";
import { makePanel } from "./settingsHandlerTestUtils";

describe("llmSettingsHandlers", () => {
  it("SETTINGS_CHECK_OLLAMA reports whether Ollama is reachable", async () => {
    const { panel, posted } = makePanel();
    await llmSettingsHandlers[MessageType.SETTINGS_CHECK_OLLAMA](
      { type: MessageType.SETTINGS_CHECK_OLLAMA },
      panel,
    );
    expect(posted).toEqual([
      {
        type: MessageType.SETTINGS_OLLAMA_STATUS,
        available: true,
        endpoint: "http://localhost:11434",
      },
    ]);
  });

  it("SETTINGS_CHECK_OLLAMA explains an unreachable endpoint", async () => {
    jest.mocked(isOllamaAvailable).mockResolvedValueOnce(false);
    const { panel, posted } = makePanel();
    await llmSettingsHandlers[MessageType.SETTINGS_CHECK_OLLAMA](
      { type: MessageType.SETTINGS_CHECK_OLLAMA },
      panel,
    );
    expect(posted).toEqual([
      {
        type: MessageType.SETTINGS_OLLAMA_STATUS,
        available: false,
        endpoint: "http://localhost:11434",
        error:
          "Not reachable at http://localhost:11434. Check that the server is running and the URL is correct.",
      },
    ]);
  });

  it("SETTINGS_FETCH_MODELS reports an unknown provider instead of throwing", async () => {
    const { panel, posted } = makePanel();
    await llmSettingsHandlers[MessageType.SETTINGS_FETCH_MODELS](
      {
        type: MessageType.SETTINGS_FETCH_MODELS,
        providerId: "nope",
        modelsKey: "_nopeModels",
      },
      panel,
    );
    expect(posted).toEqual([
      {
        type: MessageType.SETTINGS_MODELS_RESULT,
        modelsKey: "_nopeModels",
        models: [],
        error: 'Unknown provider "nope".',
      },
    ]);
  });

  it("SETTINGS_FETCH_MODELS lists IDE agent models with labels", async () => {
    (vscode.lm.selectChatModels as jest.Mock).mockResolvedValueOnce([
      { id: "gpt", family: "gpt-4.1", vendor: "copilot", name: "GPT-4.1" },
    ]);
    const { panel, posted } = makePanel();
    await llmSettingsHandlers[MessageType.SETTINGS_FETCH_MODELS](
      {
        type: MessageType.SETTINGS_FETCH_MODELS,
        providerId: "ideAgent",
        modelsKey: "_ideAgentModels",
      },
      panel,
    );
    expect(posted).toEqual([
      {
        type: MessageType.SETTINGS_MODELS_RESULT,
        modelsKey: "_ideAgentModels",
        models: ["gpt"],
        labels: { gpt: "GPT-4.1 (copilot)" },
        error: undefined,
      },
    ]);
  });

  it("SETTINGS_GET_AI_HOST reports the detected agent", async () => {
    const { panel, posted } = makePanel();
    await llmSettingsHandlers[MessageType.SETTINGS_GET_AI_HOST](
      { type: MessageType.SETTINGS_GET_AI_HOST },
      panel,
    );
    expect(posted).toEqual([
      {
        type: MessageType.SETTINGS_AI_HOST,
        agent: "clipboard",
        label: "Clipboard",
      },
    ]);
  });
});
