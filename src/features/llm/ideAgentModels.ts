/**
 * Chat models the host offers through `vscode.lm` for the Local IDE agent
 * connection (spec 129). Every vendor, not only Copilot.
 *
 * @module llm/ideAgentModels
 */

import * as vscode from "vscode";

export const NO_IDE_MODELS_MESSAGE =
  "No chat models are available. Sign in to GitHub Copilot, or install an extension that provides chat models.";

export interface ModelList {
  /** Values the model setting accepts back. */
  models: string[];
  /** Display label per value, when it differs from the value. */
  labels?: Record<string, string>;
  error?: string;
}

async function allModels(): Promise<vscode.LanguageModelChat[]> {
  if (!vscode.lm) return [];
  return (await vscode.lm.selectChatModels()) ?? [];
}

/**
 * The model for `setting`: matched by `id`, then by `family` (a migrated
 * `aiModel` value). Empty or unknown → the host default: the first Copilot
 * model, else the first model offered. Undefined when there are none.
 */
export async function selectIdeAgentModel(
  setting: string,
): Promise<vscode.LanguageModelChat | undefined> {
  const models = await allModels();
  const wanted = setting.trim();
  if (wanted) {
    const match =
      models.find((m) => m.id === wanted) ??
      models.find((m) => m.family === wanted);
    if (match) return match;
  }
  return models.find((m) => m.vendor === "copilot") ?? models[0];
}

/** Every chat model for the Settings picker, labelled "name (vendor)". */
export async function listIdeAgentModels(): Promise<ModelList> {
  try {
    if (!vscode.lm) {
      return { models: [], error: "Language Model API unavailable." };
    }
    const models = await allModels();
    if (models.length === 0) {
      return { models: [], error: NO_IDE_MODELS_MESSAGE };
    }
    const labels: Record<string, string> = {};
    for (const m of models) labels[m.id] = `${m.name} (${m.vendor})`;
    return { models: Object.keys(labels).sort(), labels };
  } catch (err) {
    return {
      models: [],
      error: err instanceof Error ? err.message : "Failed to list chat models.",
    };
  }
}
