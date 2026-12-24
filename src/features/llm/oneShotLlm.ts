/**
 * One-shot LLM helper — for callers that want a single complete string back
 * (not a stream): collect all chunks, enforce a timeout, normalize failures
 * to `null`. Shared by table naming and commit-message generation so each
 * caller doesn't re-implement the same AbortController/collect-loop.
 *
 * @module llm/oneShotLlm
 */

import type { LlmMessage, LlmProvider } from "./types";
import { createLlmProvider } from "./providerFactory";

export interface GenerateOnceOptions {
  /** Abort the request after this many ms. Default 15000. */
  timeoutMs?: number;
  /** Provider to use instead of the currently configured one (mainly for tests). */
  provider?: LlmProvider;
}

/**
 * Send `messages` to the configured LLM provider and return the fully
 * collected response text, or `null` on any failure (timeout, provider
 * unavailable, network error, etc). Never throws.
 */
export async function generateOnce(
  messages: LlmMessage[],
  options: GenerateOnceOptions = {},
): Promise<string | null> {
  const { timeoutMs = 15_000, provider = createLlmProvider() } = options;

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);

  try {
    let response = "";
    for await (const chunk of provider.generate(messages, abort.signal)) {
      response += chunk;
    }
    return response;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
