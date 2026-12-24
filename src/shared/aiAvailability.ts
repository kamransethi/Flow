/**
 * Whether the editor's own AI features are on (ADR 0016). Derived from the AI
 * connection and the vision setting, never stored.
 * Host and webview both use this helper.
 */

import { asAiConnection } from "./aiConnection";

export interface AiAvailability {
  /** Text features: Ask AI, document prompts, commit messages, table naming. */
  text: boolean;
  /** Image features: Ask AI on images. Only with the Ollama-compatible endpoint. */
  vision: boolean;
}

/** The plain error every AI request returns while its connection is Disabled. */
export const AI_DISABLED_MESSAGE =
  "AI is disabled. Choose an AI connection in Settings → AI.";

export function aiAvailability(config: {
  aiConnection?: string;
  llmVisionProvider?: string;
}): AiAvailability {
  const connection = asAiConnection(config.aiConnection) ?? "disabled";
  return {
    text: connection !== "disabled",
    vision: connection === "ollama" && config.llmVisionProvider === "Ollama",
  };
}
