/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * AI Explain extension – generates a simplified summary/explanation of the
 * current document similar to browser reading modes (Edge/Chrome).
 * Sends the document text to the extension host which calls the VS Code LM API.
 *
 * Streaming results are received as AI_EXPLAIN_CHUNK messages and rendered
 * incrementally via the unified aiExplain-unified component.
 *
 * @module aiExplain
 */

import { Extension, type Editor } from "@tiptap/core";
import type { LlmMessage } from "../../shared/llmTypes";
import { emitExtensionEvent } from "../core/extensionEventBus";
import { openInspector } from "../core/inspectorHost";
import { onHostMessage } from "../core/hostMessageRouter";
import { MessageType } from "../../shared/messageTypes";
import {
  addAiUserTurn,
  failAi,
  finishAiTurn,
  getAiSession,
  resetAiSession,
  setAiEditor,
  setAiFollowUp,
  setAiModel,
  setAiQuickActions,
  setAiStop,
  setAiTitle,
  showAiLoading,
  startAiAssistantTurn,
  streamAiText,
} from "./aiExplainSession";
// Registers the Ask AI Inspector tab.
import "./aiExplainPanel";

interface DocumentRequest {
  label: string;
  actionType: string;
  promptName: string;
}

let isLoading = false;
/** True while a request owns the streaming turn; late chunks after Stop are ignored. */
let streamActive = false;
/** Current action label shown in the context badge. */
let currentActionLabel = "AI Summary";
/** Current action type for finalising a non-streamed result. */
let currentActionType = "summary";
/** Conversation history for multi-turn chat (capped at 10 turns). */
let conversationHistory: LlmMessage[] = [];
/** What Retry does after the last request fails; absent when it cannot be repeated. */
let lastRetry: (() => void) | undefined;

// ── AI model display names ───────────────────────────────────────────────
// Spec 105 (webview-architecture-consolidation) User Story 4: these used to
// read the model display-name window fields
// directly. `EditorState.settings.aiModelDisplayName`/`aiImageModelDisplayName`
// is now the canonical value (set by webviewSettings.ts); this module keeps
// a mirror via `setAiModelDisplayNames` (same pattern as `setPasteSettings`
// elsewhere) since it's a TipTap extension module without a direct
// `EditorState` reference.
let _modelDisplayName = "";
let _imageModelDisplayName = "";

/** Called by webviewSettings.ts to keep the displayed model names in sync. */
export function setAiModelDisplayNames(
  modelDisplayName: string,
  imageModelDisplayName: string,
): void {
  _modelDisplayName = modelDisplayName;
  _imageModelDisplayName = imageModelDisplayName;
}

function endRequest(): void {
  isLoading = false;
  streamActive = false;
}

/** Stop: tell the host and keep what has streamed so far as the answer. */
function stopRequest(): void {
  emitExtensionEvent("ai:explain-stop", {});
  const streamed = getAiSession().turns.find((turn) => turn.streaming);
  endRequest();
  if (!streamed?.text) {
    failAi("Stopped before an answer arrived.", lastRetry);
    return;
  }
  finishAiTurn(streamed.text, currentActionType);
  setAiFollowUp({ label: currentActionLabel, send: sendFollowUp });
}

/**
 * Open the Ask AI tab on a fresh conversation, with a loading line and an
 * empty assistant turn that chunks stream into.
 */
function beginRequest(opts: {
  title: string;
  loadingLabel: string;
  actionType: string;
  modelName: string;
}): void {
  resetAiSession();
  conversationHistory = [];
  setAiTitle(opts.title);
  setAiModel(opts.modelName);
  openInspector("ai");
  startAiAssistantTurn(opts.actionType);
  setAiStop(stopRequest);
  showAiLoading(opts.loadingLabel);
  streamActive = true;
}

/** Handle a follow-up query submitted from the compose box. */
function sendFollowUp(query: string, addTurn = true): void {
  if (isLoading) return;
  isLoading = true;
  streamActive = true;
  currentActionType = "followup";
  lastRetry = () => sendFollowUp(query, false);

  if (addTurn) addAiUserTurn(query);
  startAiAssistantTurn("followup");
  setAiStop(stopRequest);
  showAiLoading("Thinking\u2026");

  const history = conversationHistory.slice(-10);
  emitExtensionEvent("ai:explain-followup", { query, history });
}

function runDocumentRequest(editor: Editor, request: DocumentRequest): boolean {
  if (isLoading) return false;

  currentActionLabel = request.label;
  currentActionType = request.actionType;
  lastRetry = () => {
    runDocumentRequest(editor, request);
  };

  const docText = editor.state.doc.textContent;
  if (!docText.trim()) {
    resetAiSession();
    setAiTitle(request.label);
    openInspector("ai");
    failAi("Document is empty.");
    return false;
  }

  isLoading = true;
  beginRequest({
    title: request.label,
    loadingLabel: "Analyzing document\u2026",
    actionType: request.actionType,
    modelName: _modelDisplayName,
  });
  emitExtensionEvent("ai:explain", {
    documentText: docText,
    promptName: request.promptName,
  });
  return true;
}

/** Action labels for the tab title. */
const IMAGE_ASK_TITLES: Record<string, string> = {
  explain: "Explain Image",
  altText: "Generate Alt Text",
  extractText: "Extract Text",
  describe: "Describe Image",
  custom: "Ask About Image",
};

/**
 * Open the Ask AI tab in image-ask mode with a loading line.
 */
export function showImageAskLoading(action: string): void {
  currentActionLabel = IMAGE_ASK_TITLES[action] || "Image Analysis";
  currentActionType = action;
  lastRetry = undefined;
  isLoading = true;
  beginRequest({
    title: currentActionLabel,
    loadingLabel: "Analyzing image\u2026",
    actionType: action,
    modelName: _imageModelDisplayName,
  });
}

/**
 * Handle an IMAGE_ASK_RESULT message from the extension host.
 */
export function handleImageAskResult(data: {
  success: boolean;
  action: string;
  response?: string;
  error?: string;
  modelName?: string;
}): void {
  if (data.modelName) setAiModel(data.modelName);

  endRequest();
  if (!data.success || !data.response) {
    failAi(data.error || "Could not analyze image.");
    return;
  }
  finishAiTurn(data.response, data.action);
}

/**
 * Handle the AI_EXPLAIN_CHUNK message — incremental text chunk from extension host.
 */
export function handleAiExplainChunk(data: {
  text: string;
  fullText: string;
}): void {
  if (!streamActive) return;
  streamAiText(data.fullText);
}

/**
 * Handle the AI_EXPLAIN_DONE message — stream complete.
 */
export function handleAiExplainDone(data: {
  fullText: string;
  modelName?: string;
}): void {
  if (data.modelName) setAiModel(data.modelName);
  if (!streamActive) return;

  const fullText = data.fullText;
  endRequest();
  finishAiTurn(fullText, currentActionType);

  conversationHistory.push({
    role: "user",
    content: `[${currentActionLabel}]`,
  });
  conversationHistory.push({ role: "assistant", content: fullText });
  if (conversationHistory.length > 20) {
    conversationHistory = conversationHistory.slice(-20);
  }

  setAiFollowUp({ label: currentActionLabel, send: sendFollowUp });
}

/**
 * Handle the legacy AI_EXPLAIN_RESULT message (error path only going forward).
 */
export function handleAiExplainResult(data: {
  success: boolean;
  explanation?: string;
  error?: string;
  modelName?: string;
  handedOff?: boolean;
}): void {
  if (data.modelName) setAiModel(data.modelName);

  endRequest();
  if (!data.success || !data.explanation) {
    failAi(data.error || "Could not generate explanation.", lastRetry);
    return;
  }

  // Handed to the host agent (spec 129): the notice says where the answer is;
  // there is no answer here to follow up on.
  if (data.handedOff) {
    finishAiTurn(data.explanation, currentActionType);
    return;
  }

  // Fallback: non-streaming result — render as a completed assistant turn with actions
  finishAiTurn(data.explanation, currentActionType);
  setAiFollowUp({ label: currentActionLabel, send: sendFollowUp });
}

// Host messages (ADR 0002) — streamed explanation and image-ask results.
onHostMessage(MessageType.AI_EXPLAIN_RESULT, handleAiExplainResult);
onHostMessage(MessageType.AI_EXPLAIN_CHUNK, handleAiExplainChunk);
onHostMessage(MessageType.AI_EXPLAIN_DONE, handleAiExplainDone);
onHostMessage(MessageType.IMAGE_ASK_RESULT, handleImageAskResult);

export const AiExplain = Extension.create({
  name: "aiExplain",

  onCreate() {
    const editor = this.editor;
    setAiEditor(editor);
    setAiQuickActions([
      {
        label: "Summarize document",
        run: () => editor.commands.explainDocument(),
      },
      {
        label: "Clarify document",
        run: () => editor.commands.clarifyDocument(),
      },
    ]);
  },

  addCommands() {
    return {
      explainDocument:
        () =>
        ({ editor }) =>
          runDocumentRequest(editor, {
            label: "AI Summary",
            actionType: "summary",
            promptName: "Summarize",
          }),

      clarifyDocument:
        () =>
        ({ editor }) =>
          runDocumentRequest(editor, {
            label: "Clarify Document",
            actionType: "clarify",
            promptName: "Clarify",
          }),

      runQuickPrompt:
        (promptName: string) =>
        ({ editor }) =>
          runDocumentRequest(editor, {
            label: promptName,
            actionType: "quick-prompt",
            promptName,
          }),
    };
  },
});

export default AiExplain;

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    aiExplain: {
      explainDocument: () => ReturnType;
      clarifyDocument: () => ReturnType;
      runQuickPrompt: (promptName: string) => ReturnType;
    };
  }
}

import type { TipTapPlugin } from "../core/tipTapPlugin";

export const plugin: TipTapPlugin = {
  name: "aiExplain",
  onSettings(message, settings) {
    if (
      typeof message.modelDisplayName === "string" ||
      typeof message.imageModelDisplayName === "string"
    ) {
      setAiModelDisplayNames(
        settings.aiModelDisplayName ?? "",
        settings.aiImageModelDisplayName ?? "",
      );
    }
  },
  build(_ctx) {
    return AiExplain;
  },
};
