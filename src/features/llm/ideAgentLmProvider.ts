/**
 * Local IDE agent provider — the host's chat models through the VS Code
 * Language Model API (any vendor, spec 129). Text only: image analysis uses
 * the Ollama-compatible endpoint (ADR 0016).
 *
 * @module llm/ideAgentLmProvider
 */

import * as vscode from "vscode";
import type { LlmMessage, LlmProvider } from "./types";
import { getExtensionConfig } from "../../config/extensionConfig";
import { NO_IDE_MODELS_MESSAGE, selectIdeAgentModel } from "./ideAgentModels";

export class IdeAgentLmProvider implements LlmProvider {
  async *generate(
    messages: LlmMessage[],
    abortSignal?: AbortSignal,
  ): AsyncGenerator<string> {
    const model = await selectIdeAgentModel(getExtensionConfig().ideAgentModel);
    if (!model) throw new Error(NO_IDE_MODELS_MESSAGE);

    const lmMessages = messages.map((m) =>
      vscode.LanguageModelChatMessage.User(m.content),
    );

    const tokenSource = new vscode.CancellationTokenSource();
    if (abortSignal) {
      abortSignal.addEventListener("abort", () => tokenSource.cancel(), {
        once: true,
      });
    }

    const response = await model.sendRequest(lmMessages, {}, tokenSource.token);

    for await (const chunk of response.text) {
      if (abortSignal?.aborted) {
        break;
      }
      yield chunk;
    }
  }
}
