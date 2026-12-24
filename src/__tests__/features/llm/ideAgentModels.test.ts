import * as vscode from "vscode";
import {
  listIdeAgentModels,
  selectIdeAgentModel,
} from "../../../features/llm/ideAgentModels";

const selectChatModels = vscode.lm.selectChatModels as jest.Mock;

function model(id: string, family: string, vendor: string, name = id) {
  return { id, family, vendor, name };
}

const MODELS = [
  model("ollama-llama", "llama3", "ollama-chat", "Llama 3"),
  model("copilot-gpt-4.1", "gpt-4.1", "copilot", "GPT-4.1"),
  model("copilot-other", "other-model-4", "copilot", "Other Model 4"),
];

beforeEach(() => {
  selectChatModels.mockReset().mockResolvedValue(MODELS);
});

describe("selectIdeAgentModel", () => {
  it("asks for every vendor's models", async () => {
    await selectIdeAgentModel("");
    expect(selectChatModels).toHaveBeenCalledWith();
  });

  it("host default prefers the first Copilot model", async () => {
    expect((await selectIdeAgentModel(""))?.id).toBe("copilot-gpt-4.1");
  });

  it("host default takes any model when Copilot offers none", async () => {
    selectChatModels.mockResolvedValue([MODELS[0]]);
    expect((await selectIdeAgentModel(""))?.id).toBe("ollama-llama");
  });

  it("matches the setting by id, then by family (migrated aiModel)", async () => {
    expect((await selectIdeAgentModel("copilot-other"))?.id).toBe(
      "copilot-other",
    );
    expect((await selectIdeAgentModel("llama3"))?.id).toBe("ollama-llama");
  });

  it("falls back to the host default for an unknown model", async () => {
    expect((await selectIdeAgentModel("gpt-2"))?.id).toBe("copilot-gpt-4.1");
  });

  it("returns undefined with no models", async () => {
    selectChatModels.mockResolvedValue([]);
    expect(await selectIdeAgentModel("")).toBeUndefined();
  });
});

describe("listIdeAgentModels", () => {
  it("lists ids with 'name (vendor)' labels", async () => {
    const result = await listIdeAgentModels();
    expect(result.models).toEqual([
      "copilot-gpt-4.1",
      "copilot-other",
      "ollama-llama",
    ]);
    expect(result.labels).toEqual({
      "copilot-other": "Other Model 4 (copilot)",
      "copilot-gpt-4.1": "GPT-4.1 (copilot)",
      "ollama-llama": "Llama 3 (ollama-chat)",
    });
    expect(result.error).toBeUndefined();
  });

  it("explains an empty list", async () => {
    selectChatModels.mockResolvedValue([]);
    const result = await listIdeAgentModels();
    expect(result.models).toEqual([]);
    expect(result.error).toMatch(/No chat models are available/);
  });

  it("reports a thrown error", async () => {
    selectChatModels.mockRejectedValue(new Error("lm broke"));
    expect((await listIdeAgentModels()).error).toBe("lm broke");
  });
});
