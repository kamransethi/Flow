/**
 * Author: Flux Software
 *
 * AI feature handlers for the markdown editor.
 * Extracted from MarkdownEditorProvider for modularity.
 */

import * as vscode from "vscode";
import {
  MessageType,
  type WebviewToHostPayloadMap,
} from "../../shared/messageTypes";
import { isPromptEnabled } from "../../shared/quickPromptsModel";
import { type HandlerContext, type MessageRouter } from "../messageRouter";
import {
  cancelAiRefineRequest,
  handleAiRefineRequest,
} from "../../features/ai/refineHandler";
import { handleAiExplainRequest } from "../../features/ai/explainHandler";
import {
  handleImageAskRequest,
  type ImageAskAction,
} from "../../features/ai/imageAskHandler";

/** Register all AI message handlers with the router. */
export function registerAiHandlers(
  router: MessageRouter,
  context: vscode.ExtensionContext,
): void {
  router.register(MessageType.AI_REFINE, handleAiRefine);
  router.register(MessageType.AI_REFINE_CANCEL, handleAiRefineCancel);
  router.register(MessageType.AI_EXPLAIN, (message, ctx) =>
    handleAiExplain(message, ctx, context),
  );
  router.register(MessageType.AI_EXPLAIN_STOP, handleAiExplainStop);
  router.register(MessageType.AI_EXPLAIN_FOLLOWUP, handleAiExplainFollowup);
  router.register(MessageType.GET_AI_PROMPTS, (message, ctx) =>
    handleGetAiPrompts(message, ctx, context),
  );
  router.register(MessageType.IMAGE_ASK, (message, ctx) =>
    handleImageAsk(message, ctx),
  );
}

async function handleAiRefine(
  message: {
    type: string;
  } & WebviewToHostPayloadMap[typeof MessageType.AI_REFINE],
  ctx: HandlerContext,
): Promise<void> {
  await handleAiRefineRequest(ctx.webview, {
    mode: message.mode,
    selectedText: message.selectedText,
    from: message.from,
    to: message.to,
    promptText: message.promptText,
    systemPromptText: message.systemPromptText,
    documentContent: message.documentContent,
    documentTitle: message.documentTitle,
    requestId: message.requestId,
  });
}

function handleAiRefineCancel(message: {
  type: string;
  [key: string]: unknown;
}): void {
  cancelAiRefineRequest(message.requestId as string | undefined);
}

async function handleAiExplain(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
  context: vscode.ExtensionContext,
): Promise<void> {
  await handleAiExplainRequest(
    ctx.webview,
    {
      documentText: message.documentText as string,
      actionId: message.actionId as string,
      promptName: message.promptName as string | undefined,
    },
    context,
  );
}

function handleAiExplainStop(): void {
  import("../../features/ai/explainHandler").then((m) =>
    m.stopAiExplainRequest(),
  );
}

async function handleAiExplainFollowup(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const { handleAiFollowupRequest } =
    await import("../../features/ai/explainHandler");
  await handleAiFollowupRequest(ctx.webview, {
    query: message.query as string,
    history:
      (message.history as import("../../features/llm/types").LlmMessage[]) ??
      [],
  });
}

async function handleGetAiPrompts(
  _message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
  context: vscode.ExtensionContext,
): Promise<void> {
  const { loadQuickPrompts } = await import("../../features/ai/prompts");
  const prompts = (await loadQuickPrompts(context)).filter(isPromptEnabled);
  ctx.webview.postMessage({
    type: MessageType.AI_PROMPTS,
    prompts,
  });
}

async function handleImageAsk(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  await handleImageAskRequest(
    ctx.webview,
    {
      action: message.action as ImageAskAction,
      imageSrc: message.imageSrc as string,
      imageAlt: message.imageAlt as string | undefined,
      customPrompt: message.customPrompt as string | undefined,
    },
    ctx.document,
  );
}

// HostPlugin manifest — delegates to the existing register function above.
import type { HostPlugin } from "../hostPlugin";
export const plugin: HostPlugin = {
  register(router, ctx) {
    registerAiHandlers(router, ctx.extensionContext);
  },
};
