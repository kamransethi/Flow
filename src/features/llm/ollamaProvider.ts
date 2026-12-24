/**
 * Ollama LLM provider — streams responses from a local Ollama instance via HTTP.
 *
 * Uses the `/api/chat` endpoint with streaming JSON (newline-delimited).
 *
 * @module llm/ollamaProvider
 */

import type { LlmMessage, LlmProvider } from "./types";
import { logError, logInfo } from "../../core/logger";
import { getExtensionConfig } from "../../config/extensionConfig";
import {
  registerDoctorCheck,
  type DoctorCheckResult,
} from "../../services/doctorChecks";

interface OllamaChatChunk {
  message?: { content: string };
  done: boolean;
  error?: string;
}

export async function checkOllamaReachable(): Promise<DoctorCheckResult> {
  const cfg = getExtensionConfig();
  if (cfg.aiConnection !== "ollama") {
    return {
      status: "skip",
      detail:
        "Ollama-compatible endpoint not selected as AI connection — not checked",
    };
  }
  const endpoint = cfg.ollamaEndpoint.replace(/\/+$/, "");
  try {
    const res = await fetch(`${endpoint}/api/tags`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const version = await fetch(`${endpoint}/api/version`, {
      signal: AbortSignal.timeout(3000),
    })
      .then((r) => r.json() as Promise<{ version?: string }>)
      .then((j) => j.version)
      .catch(() => undefined);
    return {
      status: "pass",
      detail: `Ollama ${version ?? ""} reachable at ${endpoint}`.replace(
        "  ",
        " ",
      ),
      tools: [{ name: "ollama", status: "pass", version, path: endpoint }],
    };
  } catch (err) {
    return {
      status: "warn",
      detail: `Ollama not reachable at ${endpoint}: ${err instanceof Error ? err.message : String(err)}`,
      fixHint:
        "Install/start Ollama from https://ollama.com, or choose another AI connection in Settings.",
    };
  }
}

registerDoctorCheck({
  id: "ollama-reachable",
  label: "Ollama server",
  description:
    "Offline AI platform required for non-VS Code use of AI features, when selected as the LLM provider",
  priority: 9,
  run: checkOllamaReachable,
});

export class OllamaProvider implements LlmProvider {
  constructor(
    private readonly endpoint: string,
    private readonly model: string,
  ) {}

  async *generate(
    messages: LlmMessage[],
    abortSignal?: AbortSignal,
  ): AsyncGenerator<string> {
    yield* this._streamChat(messages, [], abortSignal);
  }

  async *generateWithVision(
    messages: LlmMessage[],
    images: string[],
    abortSignal?: AbortSignal,
  ): AsyncGenerator<string> {
    yield* this._streamChat(messages, images, abortSignal);
  }

  private async *_streamChat(
    messages: LlmMessage[],
    images: string[],
    abortSignal?: AbortSignal,
  ): AsyncGenerator<string> {
    const url = `${this.endpoint.replace(/\/+$/, "")}/api/chat`;

    // Attach images to the last user message per Ollama API convention
    const ollamaMessages = messages.map((m, i) => {
      const msg: Record<string, unknown> = { role: m.role, content: m.content };
      if (images.length > 0 && m.role === "user" && i === messages.length - 1) {
        msg.images = images;
        logInfo(
          "[Flow][LLM]",
          `Ollama: Attaching ${images.length} images to message, first image length: ${images[0]?.length || "undefined"}`,
        );
      }
      return msg;
    });

    const body = JSON.stringify({
      model: this.model,
      messages: ollamaMessages,
      stream: true,
    });

    logInfo(
      "[Flow][LLM]",
      `Ollama: Sending request to ${url} with model ${this.model}`,
    );
    logInfo("[Flow][LLM]", `Ollama: Request body size: ${body.length} bytes`);

    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        signal: abortSignal,
      });
    } catch (error: unknown) {
      if (error instanceof Error && error.name === "AbortError") {
        return;
      }
      throw new Error(
        `Ollama is not reachable at ${this.endpoint}. Please start Ollama or change your LLM provider setting.`,
        { cause: error },
      );
    }

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      logError(
        "[Flow][LLM]",
        `Ollama: Error response (status ${response.status}): ${text}`,
        { toast: false },
      );
      if (response.status === 404 && text.includes("not found")) {
        throw new Error(
          `Ollama model "${this.model}" is not available. Run \`ollama pull ${this.model}\` to download it.`,
        );
      }
      throw new Error(`Ollama request failed (${response.status}): ${text}`);
    }

    if (!response.body) {
      throw new Error("Ollama returned an empty response body.");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    try {
      while (true) {
        if (abortSignal?.aborted) {
          break;
        }

        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split("\n");
        // Keep the last incomplete line in the buffer
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;

          let chunk: OllamaChatChunk;
          try {
            chunk = JSON.parse(trimmed) as OllamaChatChunk;
          } catch {
            continue;
          }

          if (chunk.error) {
            throw new Error(`Ollama error: ${chunk.error}`);
          }

          if (chunk.message?.content) {
            yield chunk.message.content;
          }

          if (chunk.done) {
            return;
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }
}
