/**
 * Author: Flux Software
 *
 * Extension-host AI Explain.
 * Takes document text and produces a simplified, structured explanation
 * similar to browser reading/summary modes (Edge, Chrome).
 *
 * @module aiExplain (extension host)
 */

import * as vscode from "vscode";
import { MessageType } from "../../shared/messageTypes";
import { createLlmProvider, getModelDisplayName } from "../llm/providerFactory";
import type { LlmMessage } from "../llm/types";
import { assertProviderAvailable } from "../llm/providerAvailability";
import { getPromptByName, resolveTemplateVars } from "./prompts";
import { getExtensionConfig } from "../../config/extensionConfig";
import {
  AI_DISABLED_MESSAGE,
  aiAvailability,
} from "../../shared/aiAvailability";
import { logError } from "../../core/logger";
import { getActiveDocumentUri } from "../../core/activeWebview";
import {
  buildExplainHandoffPrompt,
  handOffToHostAgent,
  shouldHandOffToHostAgent,
} from "../llm/hostAgentHandoff";

/**
 * Local IDE agent without a chat model: send the task to the host agent and
 * reply with the notice as the answer (spec 129). Returns true when it handed off.
 */
async function handOffIfHostAgent(
  webview: vscode.Webview,
  task: string,
  documentText?: string,
): Promise<boolean> {
  if (!(await shouldHandOffToHostAgent())) return false;
  // The agent reads an attached file itself; inline the text only without one.
  const inline = getActiveDocumentUri() ? undefined : documentText;
  const notice = await handOffToHostAgent(
    buildExplainHandoffPrompt(task, inline),
  );
  void webview.postMessage({
    type: MessageType.AI_EXPLAIN_RESULT,
    success: true,
    handedOff: true,
    explanation: notice,
  });
  return true;
}

/**
 * Posts the plain disabled error and returns true while text AI is off
 * (ADR 0016).
 */
function refuseWhileDisabled(webview: vscode.Webview): boolean {
  if (aiAvailability(getExtensionConfig()).text) return false;
  void webview.postMessage({
    type: MessageType.AI_EXPLAIN_RESULT,
    success: false,
    error: AI_DISABLED_MESSAGE,
  });
  return true;
}

/** Abort controller for the in-flight AI explain stream. Replaced on each new request. */
let currentExplainAbort: AbortController | null = null;

/**
 * Abort any in-flight AI explain stream.
 */
export function stopAiExplainRequest(): void {
  if (currentExplainAbort) {
    currentExplainAbort.abort();
    currentExplainAbort = null;
  }
}

/**
 * Handle a follow-up chat message from the webview.
 * Prepends conversation history to the message array before calling the LLM.
 */
export async function handleAiFollowupRequest(
  webview: vscode.Webview,
  data: { query: string; history: LlmMessage[] },
): Promise<void> {
  const { query, history } = data;
  if (refuseWhileDisabled(webview)) return;
  if (await handOffIfHostAgent(webview, query)) return;

  try {
    const provider = createLlmProvider();
    const modelName = getModelDisplayName();
    const abortController = new AbortController();
    currentExplainAbort = abortController;

    const messages: LlmMessage[] = [
      ...history,
      { role: "user", content: query },
    ];

    const MAX_RESPONSE_CHARS = 4000;
    let result = "";
    for await (const chunk of provider.generate(
      messages,
      abortController.signal,
    )) {
      if (abortController.signal.aborted) break;
      result += chunk;
      webview.postMessage({
        type: MessageType.AI_EXPLAIN_CHUNK,
        text: chunk,
        fullText: result,
      });
      if (result.length >= MAX_RESPONSE_CHARS) {
        abortController.abort();
        break;
      }
    }

    webview.postMessage({
      type: MessageType.AI_EXPLAIN_DONE,
      fullText: result.trim(),
      modelName,
    });
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : String(error);
    logError("[Flow][AI Explain]", `Follow-up failed: ${errMsg}`, {
      toast: false,
    });
    webview.postMessage({
      type: MessageType.AI_EXPLAIN_RESULT,
      success: false,
      error: `AI follow-up failed: ${errMsg}`,
    });
  }
}

/**
 * Handle an AI explain request from the webview.
 */
export async function handleAiExplainRequest(
  webview: vscode.Webview,
  data: { documentText: string; actionId?: string; promptName?: string },
  context?: vscode.ExtensionContext,
): Promise<void> {
  const { documentText, actionId, promptName } = data;
  if (refuseWhileDisabled(webview)) return;

  try {
    // Truncate very long documents to avoid token limits
    const maxChars = 15000;
    const text =
      documentText.length > maxChars
        ? documentText.slice(0, maxChars) +
          "\n\n[Document truncated for analysis]"
        : documentText;

    let sysPrompt =
      "You are a document analysis assistant embedded in a markdown editor.";
    let taskPrompt = "Provide a clear analysis of the document.";

    // Look up prompt by name (new Quick Prompts) or legacy actionId
    const lookupName = promptName ?? actionId;
    if (lookupName && context) {
      const p = await getPromptByName(context, lookupName);
      if (p) {
        const vars = {
          document: text,
          title: text.split("\n")[0]?.replace(/^#+\s*/, "") ?? "",
        };
        if (p.systemPrompt)
          sysPrompt = resolveTemplateVars(p.systemPrompt, vars);
        taskPrompt = resolveTemplateVars(p.prompt, vars);
      }
    }

    if (await handOffIfHostAgent(webview, taskPrompt, text)) return;

    const ready = await assertProviderAvailable(
      webview,
      MessageType.AI_EXPLAIN_RESULT,
    );
    if (!ready) return;

    const provider = createLlmProvider();
    const modelName = getModelDisplayName();
    const abortController = new AbortController();
    currentExplainAbort = abortController;

    const messages: LlmMessage[] = [
      { role: "system", content: sysPrompt },
      {
        role: "user",
        content: `Document content:\n\n${text}\n\nTask: ${taskPrompt}`,
      },
    ];

    const MAX_RESPONSE_CHARS = 4000;
    let result = "";
    for await (const chunk of provider.generate(
      messages,
      abortController.signal,
    )) {
      if (abortController.signal.aborted) break;
      result += chunk;
      webview.postMessage({
        type: MessageType.AI_EXPLAIN_CHUNK,
        text: chunk,
        fullText: result,
      });
      if (result.length >= MAX_RESPONSE_CHARS) {
        abortController.abort();
        break;
      }
    }

    webview.postMessage({
      type: MessageType.AI_EXPLAIN_DONE,
      fullText: result.trim(),
      modelName,
    });
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : String(error);
    logError("[Flow][AI Explain]", `Explain failed: ${errMsg}`, {
      toast: false,
    });

    webview.postMessage({
      type: MessageType.AI_EXPLAIN_RESULT,
      success: false,
      error: `AI Explain failed: ${errMsg}`,
    });
  }
}
