/**
 * Author: Flux Software
 *
 * Extension-host AI text refinement.
 * Receives requests from the webview, calls the LLM provider, and sends back refined text.
 *
 * @module aiRefine (extension host)
 */

import * as vscode from "vscode";
import { MessageType } from "../../shared/messageTypes";
import { getPromptForMode } from "../../shared/aiModes";
import { createLlmProvider } from "../llm/providerFactory";
import type { LlmMessage } from "../llm/types";
import { assertProviderAvailable } from "../llm/providerAvailability";
import { resolveTemplateVars } from "./prompts";
import { logError, logInfo } from "../../core/logger";
import { getExtensionConfig } from "../../config/extensionConfig";
import {
  buildRefineHandoffPrompt,
  handOffToHostAgent,
  shouldHandOffToHostAgent,
} from "../llm/hostAgentHandoff";
import {
  AI_DISABLED_MESSAGE,
  aiAvailability,
} from "../../shared/aiAvailability";

const LOG_SCOPE = "[Flow][AI Refine]";

/** Upper bound for one refine request before the user is told it failed. */
export const AI_REFINE_TIMEOUT_MS = 120_000;

interface ActiveRefine {
  requestId: string | undefined;
  controller: AbortController;
}

let activeRefine: ActiveRefine | null = null;

/**
 * Abort the in-flight refine request. With a `requestId`, only that request
 * is cancelled so a stale Stop cannot kill a newer request.
 */
export function cancelAiRefineRequest(requestId?: string): void {
  if (!activeRefine) return;
  if (requestId !== undefined && activeRefine.requestId !== requestId) return;
  activeRefine.controller.abort();
}

// ── Prompts ─────────────────────────────────────────────────────────

// Used for built-in modes and custom: mode (legacy path, no systemPromptText).
const FALLBACK_SYSTEM_PROMPT =
  "You are a writing assistant embedded in a markdown editor. " +
  "The user will provide text and an instruction. " +
  "Return ONLY the refined text—no explanations, no markdown code fences, no preamble. " +
  "IMPORTANT: Do NOT add block-level markdown formatting such as `>` for blockquotes, " +
  "callouts, or alerts. The text will be placed back into its original formatting context automatically.";

// Appended to every system prompt so the output constraint is always enforced.
const OUTPUT_CONSTRAINT =
  " Return ONLY the refined text—no explanations, no markdown code fences, no preamble." +
  " Do NOT add block-level markdown formatting such as `>` for blockquotes, callouts, or alerts." +
  " The text will be placed back into its original formatting context automatically.";

function buildLegacyMessages(
  mode: string,
  selectedText: string,
  promptText?: string,
): LlmMessage[] {
  if (mode.startsWith("custom:")) {
    const instruction = mode.slice("custom:".length);
    return [
      {
        role: "user",
        content: `${FALLBACK_SYSTEM_PROMPT}\n\nInstruction: ${instruction}\n\nText:\n${selectedText}`,
      },
    ];
  }
  const prompt = promptText ?? getPromptForMode(mode);
  return [
    {
      role: "user",
      content: `${FALLBACK_SYSTEM_PROMPT}\n\n${prompt}\n\n${selectedText}`,
    },
  ];
}

/** The instruction a Refine request carries, for a host-agent hand-off. */
function refineInstruction(
  mode: string,
  promptText: string | undefined,
  systemPromptText: string | undefined,
  vars: { document: string; title: string },
): string {
  if (systemPromptText) return resolveTemplateVars(systemPromptText, vars);
  if (mode.startsWith("custom:")) return mode.slice("custom:".length);
  return promptText ?? getPromptForMode(mode);
}

// ── Main handler ────────────────────────────────────────────────────

/**
 * Handle an AI refine request from the webview.
 *
 * @param webview - The webview panel to send the result back to.
 * @param data - The request payload.
 */
export async function handleAiRefineRequest(
  webview: vscode.Webview,
  data: {
    mode: string;
    selectedText: string;
    from: number;
    to: number;
    promptText?: string;
    systemPromptText?: string;
    documentContent?: string;
    documentTitle?: string;
    requestId?: string;
  },
): Promise<void> {
  const {
    mode,
    selectedText,
    from,
    to,
    promptText,
    systemPromptText,
    documentContent,
    documentTitle,
    requestId,
  } = data;

  // Refused before touching any running request (ADR 0016).
  if (!aiAvailability(getExtensionConfig()).text) {
    webview.postMessage({
      type: MessageType.AI_REFINE_RESULT,
      success: false,
      error: AI_DISABLED_MESSAGE,
      from,
      to,
      requestId,
    });
    return;
  }

  // Local IDE agent without a chat model: the host agent answers and the
  // selection is left as it is (spec 129).
  if (await shouldHandOffToHostAgent()) {
    const instruction = refineInstruction(mode, promptText, systemPromptText, {
      document: documentContent ?? "",
      title: documentTitle ?? "",
    });
    const notice = await handOffToHostAgent(
      buildRefineHandoffPrompt(instruction, selectedText),
    );
    webview.postMessage({
      type: MessageType.AI_REFINE_RESULT,
      success: true,
      handedOff: true,
      notice,
      from,
      to,
      requestId,
    });
    return;
  }

  // A newer request supersedes any still-running one.
  activeRefine?.controller.abort();
  const abortController = new AbortController();
  const self: ActiveRefine = { requestId, controller: abortController };
  activeRefine = self;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    abortController.abort();
  }, AI_REFINE_TIMEOUT_MS);

  const aborted = new Promise<never>((_, reject) => {
    abortController.signal.addEventListener("abort", () =>
      reject(new Error(timedOut ? "The request timed out." : "cancelled")),
    );
  });
  // Rejection is consumed through the race below; this avoids an unhandled
  // rejection when the request finishes first.
  aborted.catch(() => undefined);

  try {
    const ready = await assertProviderAvailable(
      webview,
      MessageType.AI_REFINE_RESULT,
      { from, to, requestId },
    );
    if (!ready) return;

    const provider = createLlmProvider();

    let messages: LlmMessage[];
    if (systemPromptText) {
      // New design: the user-configured prompt is the system message;
      // the selected text is the user message.
      const resolvedSystem =
        resolveTemplateVars(systemPromptText, {
          document: documentContent ?? "",
          title: documentTitle ?? "",
        }) + OUTPUT_CONSTRAINT;
      messages = [
        { role: "system", content: resolvedSystem },
        { role: "user", content: selectedText },
      ];
    } else {
      messages = buildLegacyMessages(mode, selectedText, promptText);
    }

    // Raced against the abort signal so a provider that ignores AbortSignal
    // still stops blocking the request.
    const consume = async (): Promise<string> => {
      let text = "";
      for await (const chunk of provider.generate(
        messages,
        abortController.signal,
      )) {
        if (abortController.signal.aborted) break;
        text += chunk;
      }
      return text;
    };
    let refinedText = await Promise.race([consume(), aborted]);

    // Clean up any code fences the model might add despite instructions
    refinedText = refinedText
      .replace(/^```(?:markdown)?\s*\n?/i, "")
      .replace(/\n?```\s*$/i, "")
      .trim();

    webview.postMessage({
      type: MessageType.AI_REFINE_RESULT,
      success: true,
      refinedText,
      from,
      to,
      requestId,
    });
  } catch (error: unknown) {
    if (abortController.signal.aborted && !timedOut) {
      logInfo(LOG_SCOPE, "Request cancelled by user.");
      return;
    }

    let errorMessage = "AI refinement failed.";

    if (error instanceof Error) {
      errorMessage = error.message;
    }

    logError(LOG_SCOPE, `Refine failed: ${errorMessage}`, { toast: false });

    webview.postMessage({
      type: MessageType.AI_REFINE_RESULT,
      success: false,
      error: errorMessage,
      from,
      to,
      requestId,
    });
  } finally {
    clearTimeout(timer);
    if (activeRefine === self) activeRefine = null;
  }
}
