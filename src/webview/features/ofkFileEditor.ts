/**
 * Webview of the `.ofk` file editor (spec 168 US4): the source on one side,
 * the live preview and a view picker on the other. The host's TextDocument is
 * the source of truth: edits go out as OFK_DOCUMENT_CHANGED (debounced), and
 * OFK_DOCUMENT_UPDATE pushes external changes in without a reload.
 */
import "../shared/layers.css";
import "../extensions/ofk.css";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import type { OfkRenderResult } from "../../shared/ofkTypes";
import { requestOfkRender } from "../extensions/ofkRenderClient";
import { mountOfkSvg } from "../extensions/ofkSvg";
import { createSpinner } from "../core/uiDomButtons";
import { createInlineError, createSelect } from "../core/uiDomFields";
import { createPanelShell } from "../core/uiDomPanels";
import { initFlowTheme } from "../shared/flowTheme";
import { getVscodeApi } from "../utils/vscodeApi";

const SEND_DELAY_MS = 250;

export function mountOfkFileEditor(
  root: HTMLElement,
  initialText: string,
  fileName?: string,
): { setText(text: string): void } {
  root.classList.add("ofk-file-editor");
  const source = document.createElement("textarea");
  source.className = "ofk-file-source ofk-source-editor";
  source.setAttribute("aria-label", "OpenFlowKit source");
  source.spellcheck = false;
  source.value = initialText;

  const preview = document.createElement("div");
  preview.className = "ofk-file-preview";
  const toolbar = document.createElement("div");
  toolbar.className = "ofk-file-toolbar";
  const drawing = document.createElement("div");
  drawing.className = "ofk-render-block";
  preview.append(toolbar, drawing);
  const content = document.createElement("div");
  content.className = "ofk-file-content";
  content.append(source, preview);
  const shell = createPanelShell({
    title: "OpenFlowKit",
    fileName,
    mark: "graph",
    items: [],
    body: content,
  });
  root.replaceChildren(shell.el);

  let view: string | null = null;
  let renderSeq = 0;
  let sendTimer: ReturnType<typeof setTimeout> | null = null;

  const showResult = (result: OfkRenderResult) => {
    const holder = document.createElement("div");
    const children: HTMLElement[] = [];
    if (result.svg) {
      mountOfkSvg(holder, result.svg);
      children.push(holder);
    } else {
      const error = document.createElement("div");
      error.className = "ofk-file-error";
      error.appendChild(
        createInlineError({
          message: "Could not draw the diagram",
          reason: result.unavailable ?? "Nothing to draw",
          hint: "Fix the source on the left, then retry.",
          onRetry: () => void render(),
        }),
      );
      children.push(error);
    }
    if (result.problems.length > 0) {
      const list = document.createElement("ul");
      list.className = "ofk-problems";
      for (const p of result.problems) {
        const li = document.createElement("li");
        li.dataset.severity = p.severity;
        li.textContent = `Line ${p.line}: ${p.message}`;
        list.appendChild(li);
      }
      children.push(list);
    }
    drawing.replaceChildren(...children);

    toolbar.replaceChildren();
    if (result.views.length > 1) {
      const picker = createSelect({
        ariaLabel: "View",
        size: "sm",
        className: "ofk-view-picker",
        value: result.view ?? result.views[0],
        options: result.views.map((v) => ({ value: v, label: v })),
      });
      picker.addEventListener("change", () => {
        view = picker.value;
        void render();
      });
      toolbar.appendChild(picker);
    }
  };

  const render = async () => {
    const seq = ++renderSeq;
    toolbar.replaceChildren();
    drawing.replaceChildren(createSpinner({ size: "sm" }));
    const result = await requestOfkRender(source.value, view);
    if (seq === renderSeq) showResult(result);
  };

  source.addEventListener("input", () => {
    void render();
    if (sendTimer) clearTimeout(sendTimer);
    sendTimer = setTimeout(() => {
      sendTimer = null;
      postTypedMessage(MessageType.OFK_DOCUMENT_CHANGED, {
        text: source.value,
      });
    }, SEND_DELAY_MS);
  });

  void render();
  return {
    setText(text: string) {
      // A pending local edit wins over the echo of an older document state.
      if (sendTimer || text === source.value) return;
      source.value = text;
      void render();
    },
  };
}

declare global {
  interface Window {
    FLOW_OFK_INIT?: { text: string; fileName?: string };
  }
}

const init = window.FLOW_OFK_INIT;
if (init) {
  initFlowTheme(undefined);
  const api = getVscodeApi();
  if (api) window.vscode = api as NonNullable<Window["vscode"]>;
  const root = document.getElementById("root");
  if (root) {
    const editor = mountOfkFileEditor(root, init.text, init.fileName);
    window.addEventListener("message", (event: MessageEvent) => {
      const data = event.data as { type?: string; text?: unknown } | null;
      if (
        data?.type === MessageType.OFK_DOCUMENT_UPDATE &&
        typeof data.text === "string"
      ) {
        editor.setText(data.text);
      }
    });
    postTypedMessage(MessageType.OFK_PANEL_READY, {});
  }
}
