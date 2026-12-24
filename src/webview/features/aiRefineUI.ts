/**
 * Author: Flux Software
 *
 * Webview-side AI text refinement module.
 * Sends selected text + mode to the extension host via postMessage,
 * and handles the response by replacing the selection.
 *
 * @module aiRefine (webview)
 */

import type { Editor } from "@tiptap/core";
import { DialogSystem } from "../core/dialogSystem";
import { getFormParts } from "../core/dialogFormParts";
import {
  createInlineError,
  createInlineProgress,
  createInlineStatus,
} from "../core/uiDomFields";
import { MessageType } from "../../shared/messageTypes";
import type { VsCodeApi } from "../utils/vscodeApi";
import { registerEditorFeature } from "../core/featureRegistry";
import { registerEditorCommand } from "../core/editorCommands";
import { onHostMessage } from "../core/hostMessageRouter";
import {
  setAiRefineRequester,
  type AiRefineOpts,
} from "../core/aiRefineRequest";

// ── State ───────────────────────────────────────────────────────────

type RefineOpts = AiRefineOpts;

type RefineRequest = {
  mode: string;
  selectedText: string;
  from: number;
  to: number;
  opts?: RefineOpts;
};

export type AiRefineState =
  | { kind: "idle" }
  | { kind: "running"; requestId: string; request: RefineRequest }
  | { kind: "error"; message: string; request: RefineRequest }
  /** Handed to the host agent: the text is unchanged (spec 129). */
  | { kind: "notice"; message: string }
  | { kind: "cancelled" };

/** How long a hand-off notice stays before it clears itself. */
export const AI_REFINE_NOTICE_MS = 8000;
let noticeTimer: ReturnType<typeof setTimeout> | undefined;

let state: AiRefineState = { kind: "idle" };
let statusEl: HTMLElement | null = null;
let requestCounter = 0;
let _vscode: VsCodeApi = null;

export function getAiRefineState(): AiRefineState {
  return state;
}

export function initAiRefineUI(vscode: VsCodeApi): void {
  _vscode = vscode;
}

/** Last custom refinement command, persisted across dialog invocations. */
let lastCustomCommand = "";

// ── API ─────────────────────────────────────────────────────────────

/**
 * Send a refine request to the extension host.
 * The extension host will invoke vscode.lm and reply with aiRefineResult.
 * Pass `promptText` when the instruction comes from settings-based selection
 * prompts so the extension host can use it directly without a storage lookup.
 */
export function requestAiRefine(
  mode: string,
  selectedText: string,
  from: number,
  to: number,
  opts?: RefineOpts,
): void {
  if (!_vscode) {
    console.error("[Flow] Cannot send AI refine: vscode API not available");
    return;
  }

  const requestId = `ai-refine-${++requestCounter}`;
  state = {
    kind: "running",
    requestId,
    request: { mode, selectedText, from, to, opts },
  };

  _vscode.postMessage({
    type: MessageType.AI_REFINE,
    requestId,
    mode,
    selectedText,
    from,
    to,
    ...(opts?.promptText !== undefined && { promptText: opts.promptText }),
    ...(opts?.systemPromptText !== undefined && {
      systemPromptText: opts.systemPromptText,
    }),
    ...(opts?.documentContent !== undefined && {
      documentContent: opts.documentContent,
    }),
    ...(opts?.documentTitle !== undefined && {
      documentTitle: opts.documentTitle,
    }),
  });

  renderStatus();
}

/** Stop the running request: tell the host to abort and ignore any late reply. */
export function cancelAiRefine(): void {
  if (state.kind !== "running") return;
  _vscode?.postMessage({
    type: MessageType.AI_REFINE_CANCEL,
    requestId: state.requestId,
  });
  state = { kind: "cancelled" };
  renderStatus();
}

/** Clear the inline status (error dismissed, or reset). */
export function dismissAiRefineStatus(): void {
  state = { kind: "idle" };
  renderStatus();
}

function retryAiRefine(): void {
  if (state.kind !== "error") return;
  const { mode, selectedText, from, to, opts } = state.request;
  requestAiRefine(mode, selectedText, from, to, opts);
}

// Host message (ADR 0002).
onHostMessage(MessageType.AI_REFINE_RESULT, (message, ctx) => {
  const editor = ctx.getEditor();
  if (editor) handleAiRefineResult(editor, message);
});

/**
 * Handle the AI refine response from the extension host.
 * Replaces the original selection range with the refined text.
 */
export function handleAiRefineResult(
  editor: Editor,
  data: {
    success: boolean;
    refinedText?: string;
    error?: string;
    from: number;
    to: number;
    requestId?: string;
    handedOff?: boolean;
    notice?: string;
  },
): void {
  // Replies for a cancelled or superseded request must not touch the document.
  if (state.kind !== "running") return;
  if (data.requestId !== undefined && data.requestId !== state.requestId) {
    return;
  }

  if (data.success && data.handedOff) {
    state = {
      kind: "notice",
      message: data.notice ?? "Sent to your agent. The text was not changed.",
    };
    renderStatus();
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => {
      if (state.kind === "notice") dismissAiRefineStatus();
    }, AI_REFINE_NOTICE_MS);
    return;
  }

  if (!data.success || !data.refinedText) {
    const reason = data.success
      ? "The model returned no text."
      : data.error || "Unknown error.";
    state = { kind: "error", message: reason, request: state.request };
    renderStatus();
    return;
  }

  state = { kind: "idle" };
  renderStatus();

  // Replace the original selection range with the refined text
  try {
    const { from, to } = data;
    const docLength = editor.state.doc.content.size;

    // Validate positions are still within document bounds
    const safeFrom = Math.min(from, docLength);
    const safeTo = Math.min(to, docLength);

    // Check if the selection is inside a wrapper node (blockquote, alert/callout)
    // so we can preserve the parent formatting context
    const $from = editor.state.doc.resolve(safeFrom);
    let insideWrapper = false;
    for (let depth = $from.depth; depth > 0; depth--) {
      const nodeName = $from.node(depth).type.name;
      if (
        nodeName === "blockquote" ||
        nodeName === "callout" ||
        nodeName === "alert"
      ) {
        insideWrapper = true;
        break;
      }
    }

    if (insideWrapper) {
      // Use selection-based replacement: set selection, delete, then insertContent
      // insertContent at cursor position respects the parent node context
      editor
        .chain()
        .focus()
        .setTextSelection({ from: safeFrom, to: safeTo })
        .deleteSelection()
        .insertContent(data.refinedText, {
          parseOptions: { preserveWhitespace: false },
        })
        .run();
    } else {
      editor
        .chain()
        .focus()
        .insertContentAt({ from: safeFrom, to: safeTo }, data.refinedText, {
          contentType: "markdown",
        })
        .run();
    }
  } catch (error) {
    console.error("[Flow] Failed to apply AI refinement:", error);
  }
}

/**
 * Show a modal input for custom refine instructions.
 */
export function showCustomRefineInput(
  editor: Editor,
  selectedText: string,
  from: number,
  to: number,
): void {
  const handle = DialogSystem.openForm({
    title: "Refine with a custom instruction",
    body: "Describe how you want the text to be refined.",
    primary: "Refine",
    fields: [
      {
        name: "instruction",
        label: "Instruction",
        type: "textarea",
        placeholder: "e.g., Make it sound more professional…",
        value: lastCustomCommand,
        required: true,
      },
    ],
    onSubmit: (values) => {
      const customInstruction = values.instruction.trim();
      lastCustomCommand = customInstruction;
      requestAiRefine(`custom:${customInstruction}`, selectedText, from, to);
    },
  });

  const { primary } = getFormParts(handle.dialog);
  handle.dialog
    .querySelector("textarea")!
    .addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        primary.click();
      }
    });

  void handle.result.then(() => editor.commands.focus());
}

// ── Inline status ───────────────────────────────────────────────────

function renderStatus(): void {
  statusEl?.remove();
  statusEl = null;
  if (state.kind === "notice") {
    const notice = document.createElement("div");
    notice.className = "ai-refine-status";
    notice.appendChild(createInlineStatus("info", state.message));
    document.body.appendChild(notice);
    statusEl = notice;
    return;
  }
  if (state.kind !== "running" && state.kind !== "error") return;

  const el = document.createElement("div");
  el.className = "ai-refine-status";

  if (state.kind === "running") {
    el.setAttribute("role", "status");
    el.appendChild(
      createInlineProgress({
        label: "Refining selection…",
        onStop: cancelAiRefine,
      }),
    );
  } else {
    el.appendChild(
      createInlineError({
        message: "Couldn't refine the text.",
        reason: state.message,
        onRetry: retryAiRefine,
        onDismiss: dismissAiRefineStatus,
      }),
    );
  }

  document.body.appendChild(el);
  statusEl = el;
}

// Core Ask AI builders (core/askAiEntries.ts) reach requestAiRefine through
// this port, so webview core never imports this feature.
setAiRefineRequester(requestAiRefine);

registerEditorFeature("aiRefineUI", {
  onInit(_editor, ctx) {
    initAiRefineUI(ctx.vscode);
  },
});

registerEditorCommand({
  id: "selection.askAi",
  isEnabled: (editor) => !editor.state.selection.empty,
  run: (editor) => {
    const { from, to } = editor.state.selection;
    if (from === to) {
      return;
    }

    showCustomRefineInput(
      editor,
      editor.state.doc.textBetween(from, to, "\n"),
      from,
      to,
    );
  },
});
