/**
 * Author: Flux Software
 *
 * Ask AI tab of the Inspector — the view for document analysis (text
 * operations) and image analysis (image ask) results.
 *
 * - Renders the conversation held in aiExplainSession.ts (assistant turns,
 *   user turns, follow-up input, per-turn Copy / Insert below actions)
 * - Streams chunks into the active turn without rebuilding the thread
 * - Loading and Stop, errors with Retry and the empty state use the shared
 *   inline components
 *
 * Renders read-only Markdown with `marked()` and `.md-prose` like every other
 * read-only prose surface. Spec 136: LLM output is untrusted; rendered HTML is
 * sanitised before it reaches the DOM.
 *
 * @module aiExplain-unified
 */

import type { Editor } from "@tiptap/core";
import { Marked } from "marked";
import { escapeHtml } from "../utils/escapeHtml";
import { flashIconFeedback } from "../core/uiDomEmbedCard";
import { sanitizeHtmlToFragment } from "../utils/sanitizeHtml";
import { getAiState, onAiStateChange } from "../core/aiState";
import {
  notifyInspectorTabsChanged,
  registerInspectorTab,
} from "../core/inspectorTabs";
import { createButton, createIconButton } from "../core/uiDomButtons";
import {
  createEmptyState,
  createInlineError,
  createInlineProgress,
  createTextarea,
} from "../core/uiDomFields";
import {
  dismissAiError,
  getAiSession,
  resetAiSession,
  subscribeAiSession,
  type AiChange,
  type AiTurn,
} from "./aiExplainSession";

/** Read-only prose renderer: raw HTML is escaped, output is sanitised. */
const proseMarked = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    html: ({ text }) => escapeHtml(text),
  },
});

/**
 * Render a markdown string to HTML. The result is not trusted: callers pass it
 * through `sanitizeHtmlToFragment` before it reaches the DOM, and raw HTML is
 * shown as text.
 */
export function renderMarkdown(text: string): string {
  return proseMarked.parse(text, { async: false }) as string;
}

const INSERT_BELOW_ACTIONS = new Set([
  "extractText",
  "describe",
  "summary",
  "clarify",
  "followup",
]);

function actionButton(
  icon: string,
  label: string,
  onClick: (button: HTMLButtonElement) => void,
): HTMLButtonElement {
  const button = createIconButton({ icon, label, size: "sm" });
  button.addEventListener("click", () => onClick(button));
  return button;
}

function buildTurnActions(turn: AiTurn, editor: Editor | null): HTMLElement {
  const row = document.createElement("div");
  row.className = "ui-ai-turn-actions";

  row.appendChild(
    actionButton("copy", "Copy", (button) => {
      void navigator.clipboard?.writeText(turn.text).then(() => {
        flashIconFeedback(button, "copy");
      });
    }),
  );

  if (editor && INSERT_BELOW_ACTIONS.has(turn.actionType)) {
    row.appendChild(
      actionButton("arrow-down", "Insert below", (button) => {
        editor
          .chain()
          .focus()
          .insertContent(turn.text, { contentType: "markdown" })
          .run();
        flashIconFeedback(button, "arrow-down");
      }),
    );
  }

  if (editor && turn.actionType === "altText") {
    row.appendChild(
      actionButton("tag", "Apply alt text", (button) => {
        editor.commands.updateAttributes("image", { alt: turn.text.trim() });
        flashIconFeedback(button, "tag");
      }),
    );
  }
  return row;
}

interface AiTabHandle {
  dispose(): void;
  refresh(): void;
}

export function mountAiTab(container: HTMLElement): AiTabHandle {
  container.classList.add("ui-ai");

  const head = document.createElement("div");
  head.className = "ui-ai-head";
  const title = document.createElement("h3");
  title.className = "ui-ai-title";
  const clear = createIconButton({
    icon: "clear-all",
    label: "Clear conversation",
    size: "sm",
    danger: true,
  });
  head.append(title, clear);

  const thread = document.createElement("div");
  thread.className = "ui-ai-thread";
  thread.setAttribute("aria-live", "polite");

  const footer = document.createElement("div");
  footer.className = "ui-ai-footer";
  container.append(head, thread, footer);

  let compose: {
    root: HTMLElement;
    badge: HTMLElement;
    input: HTMLTextAreaElement;
    send: HTMLButtonElement;
  } | null = null;
  let bubbles = new Map<number, HTMLElement>();
  let frame: number | null = null;
  let previousPhase = getAiSession().phase;

  const scrollToEnd = (): void => {
    thread.scrollTop = thread.scrollHeight;
  };

  const buildCompose = (): NonNullable<typeof compose> => {
    const root = document.createElement("div");
    root.className = "ui-ai-compose";
    const badge = document.createElement("div");
    badge.className = "ui-ai-context";
    const row = document.createElement("div");
    row.className = "ui-ai-compose-row";
    const input = createTextarea({
      rows: 1,
      placeholder: "Ask a follow-up…",
      ariaLabel: "Ask a follow-up",
      className: "ui-ai-input",
    });
    const send = createButton({
      label: "Send",
      variant: "primary",
      size: "md",
    });
    const submit = (): void => {
      const query = input.value.trim();
      const followUp = getAiSession().followUp;
      if (!query || !followUp || input.disabled) return;
      input.value = "";
      input.style.height = "auto";
      followUp.send(query);
    };
    input.addEventListener("input", () => {
      input.style.height = "auto";
      input.style.height = `${Math.min(input.scrollHeight, 96)}px`;
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        submit();
      }
    });
    send.addEventListener("click", submit);
    row.append(input, send);
    root.append(badge, row);
    return { root, badge, input, send };
  };

  const renderThread = (): void => {
    const session = getAiSession();
    thread.replaceChildren();
    bubbles = new Map();

    const hasContent =
      session.turns.length > 0 || session.phase !== "idle" || session.error;
    if (!hasContent) {
      const [first, ...rest] = session.quickActions;
      thread.appendChild(
        createEmptyState({
          icon: "sparkle",
          title: "Ask AI about this document",
          description:
            "Summarize or clarify the document, or ask about an image. Answers appear here.",
          action: first
            ? { label: first.label, onClick: first.run }
            : undefined,
        }),
      );
      if (rest.length > 0) {
        const more = document.createElement("div");
        more.className = "ui-ai-quick-actions";
        for (const action of rest) {
          more.appendChild(
            createButton({
              label: action.label,
              variant: "ghost",
              size: "sm",
              onClick: action.run,
            }),
          );
        }
        thread.appendChild(more);
      }
      return;
    }

    for (const turn of session.turns) {
      const wrap = document.createElement("div");
      wrap.className = "ui-ai-turn";
      if (turn.role === "user") {
        const bubble = document.createElement("div");
        bubble.className = "ui-ai-user";
        bubble.textContent = turn.text;
        wrap.appendChild(bubble);
      } else {
        const bubble = document.createElement("div");
        bubble.className = "ui-ai-assistant md-prose";
        if (turn.text)
          bubble.replaceChildren(
            sanitizeHtmlToFragment(renderMarkdown(turn.text)),
          );
        bubbles.set(turn.id, bubble);
        wrap.appendChild(bubble);
        if (!turn.streaming && turn.text) {
          wrap.appendChild(buildTurnActions(turn, session.editor));
        }
      }
      thread.appendChild(wrap);
    }

    if (session.phase !== "idle") {
      thread.appendChild(
        createInlineProgress({
          label:
            session.phase === "loading" ? session.loadingLabel : "Writing…",
          onStop: session.stop ?? undefined,
        }),
      );
    }
    if (session.error) {
      thread.appendChild(
        createInlineError({
          message: session.error.message,
          onRetry: session.error.retry,
          onDismiss: dismissAiError,
        }),
      );
    }
    scrollToEnd();
  };

  const renderChrome = (): void => {
    const session = getAiSession();
    title.textContent = session.title;
    clear.disabled = session.turns.length === 0 && !session.error;
    footer.textContent = session.modelName;
    footer.hidden = !session.modelName;

    if (session.followUp && session.turns.length > 0) {
      compose ??= buildCompose();
      if (!compose.root.isConnected)
        container.insertBefore(compose.root, footer);
      compose.badge.textContent = session.followUp.label;
      const busy = session.phase !== "idle";
      compose.input.disabled = busy;
      compose.send.disabled = busy;
    } else {
      compose?.root.remove();
    }
  };

  const focusInputAfterAnswer = (): void => {
    const session = getAiSession();
    const justFinished = previousPhase !== "idle" && session.phase === "idle";
    previousPhase = session.phase;
    if (!justFinished || !compose || compose.input.disabled) return;
    // Do not pull focus out of the editor if the user went back to writing.
    const active = document.activeElement;
    if (!active || active === document.body || container.contains(active)) {
      compose.input.focus();
    }
  };

  const onChange = (change: AiChange): void => {
    if (change === "chunk") {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        for (const turn of getAiSession().turns) {
          const bubble = bubbles.get(turn.id);
          if (bubble && turn.streaming) {
            bubble.replaceChildren(
              sanitizeHtmlToFragment(renderMarkdown(turn.text)),
            );
          }
        }
        scrollToEnd();
      });
      return;
    }
    if (frame !== null) {
      cancelAnimationFrame(frame);
      frame = null;
    }
    renderThread();
    renderChrome();
    focusInputAfterAnswer();
  };

  clear.addEventListener("click", () => {
    getAiSession().stop?.();
    resetAiSession();
  });

  const unsubscribe = subscribeAiSession(onChange);
  renderThread();
  renderChrome();

  return {
    dispose() {
      unsubscribe();
      if (frame !== null) cancelAnimationFrame(frame);
      container.replaceChildren();
      container.classList.remove("ui-ai");
    },
    refresh() {
      renderThread();
      renderChrome();
    },
  };
}

registerInspectorTab({
  id: "ai",
  label: "AI",
  icon: "sparkle",
  order: 50,
  mount: mountAiTab,
  // Shown only while text AI is on (ADR 0016).
  isAvailable: () => getAiState().text,
});

onAiStateChange(() => notifyInspectorTabsChanged());
