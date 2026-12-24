/**
 * LLM provider registry — single source of truth for "which AI backends exist."
 *
 * `providerFactory.ts` and `providerAvailability.ts` both used to branch on
 * the provider setting independently, so adding a third backend
 * meant touching every branch in both files. Adding a backend now means
 * adding one descriptor here — everything else looks it up by id.
 *
 * @module llm/providerRegistry
 */

import * as vscode from "vscode";
import type { ExtensionConfig } from "../../config/extensionConfig";
import { getExtensionConfig } from "../../config/extensionConfig";
import type { LlmProvider } from "./types";
import { IdeAgentLmProvider } from "./ideAgentLmProvider";
import { OllamaProvider } from "./ollamaProvider";
import { listIdeAgentModels, type ModelList } from "./ideAgentModels";
import {
  asAiConnection,
  legacyProviderToConnection,
} from "../../shared/aiConnection";

/** A single AI backend: how to build it, name it, and check it's reachable. */
export interface LlmProviderDescriptor {
  /** An `AiConnection` value (spec 129): "ideAgent" | "ollama". */
  readonly id: string;
  /** Human-readable label used in "Label / model" display strings. */
  readonly label: string;
  createTextProvider(config: ExtensionConfig): LlmProvider;
  createImageProvider(config: ExtensionConfig): LlmProvider;
  textModelName(config: ExtensionConfig): string;
  imageModelName(config: ExtensionConfig): string;
  isAvailable(): Promise<boolean>;
  /**
   * List the models this provider currently has available, for the Settings
   * UI model picker (see SettingDef type "model-select" and
   * MessageType.SETTINGS_FETCH_MODELS). `models` uses whatever identifier the
   * provider itself accepts back as a model setting (a `vscode.lm` model id,
   * an Ollama tag name); `labels` names them for display.
   */
  listModels(config: ExtensionConfig): Promise<ModelList>;
}

const ideAgentDescriptor: LlmProviderDescriptor = {
  id: "ideAgent",
  label: "Local IDE agent",
  createTextProvider: () => new IdeAgentLmProvider(),
  createImageProvider: () => new IdeAgentLmProvider(),
  textModelName: (config) => config.ideAgentModel || "host default",
  imageModelName: (config) => config.ideAgentModel || "host default",
  async isAvailable(): Promise<boolean> {
    try {
      if (!vscode.lm) return false;
      const models = await vscode.lm.selectChatModels();
      return models && models.length > 0;
    } catch {
      return false;
    }
  },
  listModels: () => listIdeAgentModels(),
};

const ollamaDescriptor: LlmProviderDescriptor = {
  id: "ollama",
  label: "Ollama",
  createTextProvider: (config) =>
    new OllamaProvider(config.ollamaEndpoint, config.ollamaModel),
  createImageProvider: (config) =>
    new OllamaProvider(config.ollamaEndpoint, config.ollamaImageModel),
  textModelName: (config) => config.ollamaModel,
  imageModelName: (config) => config.ollamaImageModel,
  isAvailable: isOllamaReachable,
  async listModels(config): Promise<ModelList> {
    const endpoint = config.ollamaEndpoint || "http://localhost:11434";
    try {
      const res = await fetch(`${endpoint}/api/tags`, {
        method: "GET",
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok)
        return { models: [], error: `Server returned ${res.status}` };
      const data = (await res.json()) as { models?: Array<{ name: string }> };
      return { models: (data.models ?? []).map((m) => m.name).sort() };
    } catch {
      return { models: [], error: "Server unreachable" };
    }
  },
};

async function isOllamaReachable(): Promise<boolean> {
  const ollamaEndpoint =
    getExtensionConfig().ollamaEndpoint || "http://localhost:11434";

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2000);
  try {
    const response = await fetch(`${ollamaEndpoint}/api/tags`, {
      method: "HEAD",
      signal: controller.signal,
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeoutId);
  }
}

/** All known AI backends. Add a new provider by appending one descriptor. */
export const LLM_PROVIDERS: readonly LlmProviderDescriptor[] = [
  ideAgentDescriptor,
  ollamaDescriptor,
];

/** The descriptor used when a config value doesn't match any known provider. */
export const DEFAULT_LLM_PROVIDER: LlmProviderDescriptor = ideAgentDescriptor;

/**
 * Look up a descriptor by connection id. Legacy `llmProvider` /
 * `llmVisionProvider` values ("GitHub Copilot", "Ollama") resolve too.
 */
export function getProviderDescriptor(
  id: string,
): LlmProviderDescriptor | undefined {
  const connection = asAiConnection(id) ?? legacyProviderToConnection(id);
  return LLM_PROVIDERS.find((p) => p.id === connection);
}
