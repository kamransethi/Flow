/** @jest-environment node */

/**
 * Tests for providerRegistry.ts — the single source of truth for known AI
 * backends, keyed by AI connection id (spec 129).
 */

import * as vscode from "vscode";
import {
  LLM_PROVIDERS,
  getProviderDescriptor,
} from "../../features/llm/providerRegistry";
import { IdeAgentLmProvider } from "../../features/llm/ideAgentLmProvider";
import { OllamaProvider } from "../../features/llm/ollamaProvider";
import type { ExtensionConfig } from "../../config/extensionConfig";

const config: ExtensionConfig = {
  aiConnection: "ollama",
  ideAgentModel: "copilot-gpt-4o",
  llmVisionProvider: "Ollama",
  ollamaEndpoint: "http://localhost:11434",
  ollamaModel: "llama3.2:latest",
  ollamaImageModel: "llava:latest",
} as ExtensionConfig;

describe("providerRegistry", () => {
  it("registers exactly the IDE agent and the Ollama-compatible endpoint", () => {
    expect(LLM_PROVIDERS.map((p) => p.id)).toEqual(["ideAgent", "ollama"]);
  });

  it("looks up a descriptor by connection id, and by legacy provider value", () => {
    expect(getProviderDescriptor("ollama")?.label).toBe("Ollama");
    expect(getProviderDescriptor("Ollama")?.id).toBe("ollama");
    expect(getProviderDescriptor("GitHub Copilot")?.id).toBe("ideAgent");
    expect(getProviderDescriptor("disabled")).toBeUndefined();
    expect(getProviderDescriptor("unknown-provider")).toBeUndefined();
  });

  it("IDE agent descriptor builds an IdeAgentLmProvider and names by ideAgentModel", () => {
    const descriptor = getProviderDescriptor("ideAgent")!;
    expect(descriptor.createTextProvider(config)).toBeInstanceOf(
      IdeAgentLmProvider,
    );
    expect(descriptor.textModelName(config)).toBe("copilot-gpt-4o");
    expect(descriptor.textModelName({ ...config, ideAgentModel: "" })).toBe(
      "host default",
    );
  });

  it("IDE agent descriptor lists every vendor's models with labels", async () => {
    (vscode.lm.selectChatModels as jest.Mock).mockResolvedValueOnce([
      { id: "m1", family: "f1", vendor: "copilot", name: "Model One" },
    ]);
    await expect(
      getProviderDescriptor("ideAgent")!.listModels(config),
    ).resolves.toEqual({
      models: ["m1"],
      labels: { m1: "Model One (copilot)" },
    });
  });

  it("Ollama descriptor builds an OllamaProvider from endpoint + model", () => {
    const descriptor = getProviderDescriptor("ollama")!;
    expect(descriptor.createTextProvider(config)).toBeInstanceOf(
      OllamaProvider,
    );
    expect(descriptor.textModelName(config)).toBe("llama3.2:latest");
    expect(descriptor.createImageProvider(config)).toBeInstanceOf(
      OllamaProvider,
    );
    expect(descriptor.imageModelName(config)).toBe("llava:latest");
  });
});
