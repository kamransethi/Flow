/**
 * Webview side of the registry CLI diagram messages: request a render, open
 * install docs, and mount the returned SVG as a data-URL image (no innerHTML,
 * no script execution).
 */

import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import type { CliDiagramRenderResult } from "../../shared/cliDiagramTypes";

const RENDER_TIMEOUT_MS = 60_000;

interface PendingRender {
  resolve: (result: CliDiagramRenderResult) => void;
  timer: ReturnType<typeof setTimeout>;
}

const pendingRenders = new Map<string, PendingRender>();
let counter = 0;
let listening = false;

function failure(formatId: string, reason: string): CliDiagramRenderResult {
  return {
    ok: false,
    error: {
      code: "render-failed",
      message: "The diagram could not be rendered",
      reason,
      diagnostics: [],
      formatId,
      cliName: formatId,
    },
  };
}

function onMessage(event: MessageEvent): void {
  const data = event.data as {
    type?: string;
    requestId?: string;
    result?: CliDiagramRenderResult;
  } | null;
  if (!data?.type || !data.requestId) return;
  if (data.type === MessageType.CLI_DIAGRAM_RENDERED) {
    if (!data.result) return;
    const pending = pendingRenders.get(data.requestId);
    if (!pending) return;
    pendingRenders.delete(data.requestId);
    clearTimeout(pending.timer);
    pending.resolve(data.result);
  }
}

function ensureListening(): void {
  if (listening) return;
  window.addEventListener("message", onMessage);
  listening = true;
}

export function requestCliDiagramRender(
  formatId: string,
  source: string,
  options: { recheck?: boolean } = {},
): Promise<CliDiagramRenderResult> {
  ensureListening();
  const requestId = `cli-render-${Date.now()}-${++counter}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (pendingRenders.delete(requestId)) {
        resolve(failure(formatId, "Rendering timed out."));
      }
    }, RENDER_TIMEOUT_MS);
    pendingRenders.set(requestId, { resolve, timer });
    postTypedMessage(MessageType.CLI_DIAGRAM_RENDER, {
      requestId,
      formatId,
      source,
      ...(options.recheck ? { recheck: true } : {}),
    });
  });
}

export function openCliDiagramDocs(formatId: string): void {
  postTypedMessage(MessageType.CLI_DIAGRAM_OPEN_DOCS, { formatId });
}

/** Mount an SVG string as an image (secure static mode: no scripts). */
export function mountCliDiagramSvg(target: HTMLElement, svg: string): void {
  target.classList.add("cli-diagram-render-block");
  const image = document.createElement("img");
  image.className = "cli-diagram-svg";
  image.alt = "Diagram preview";
  image.draggable = false;
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  target.replaceChildren(image);
}
