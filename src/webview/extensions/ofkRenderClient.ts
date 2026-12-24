/**
 * Webview side of OFK_RENDER: sends a request with an id and resolves with
 * the host's OFK_RENDERED reply for that id (spec 168). Replies for ids no
 * longer pending are dropped.
 */

import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import type { OfkRenderResult } from "../../shared/ofkTypes";
import type { OfkRenderTheme } from "../../shared/ofkMessages";
import { setOfkExportRenderer } from "../shared/ofkExportRenderer";
import { getFlowTheme } from "../shared/flowTheme";

const TIMEOUT_MS = 30_000;

const pending = new Map<string, (result: OfkRenderResult) => void>();
let counter = 0;
let listening = false;

function unavailable(message: string): OfkRenderResult {
  return {
    svg: null,
    family: "",
    views: [],
    view: null,
    problems: [],
    unavailable: message,
  };
}

function onMessage(event: MessageEvent): void {
  const data = event.data as {
    type?: string;
    requestId?: string;
    result?: OfkRenderResult;
  } | null;
  if (data?.type !== MessageType.OFK_RENDERED || !data.requestId) return;
  const resolve = pending.get(data.requestId);
  if (!resolve) return;
  pending.delete(data.requestId);
  resolve(data.result ?? unavailable("The host returned no result"));
}

export function requestOfkRender(
  source: string,
  view: string | null,
  theme: OfkRenderTheme = getFlowTheme(),
): Promise<OfkRenderResult> {
  if (!listening) {
    window.addEventListener("message", onMessage);
    listening = true;
  }
  const requestId = `ofk-${Date.now()}-${++counter}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (pending.delete(requestId))
        resolve(unavailable("Rendering timed out"));
    }, TIMEOUT_MS);
    pending.set(requestId, (result) => {
      clearTimeout(timer);
      resolve(result);
    });
    postTypedMessage(MessageType.OFK_RENDER, {
      requestId,
      source,
      view,
      theme,
    });
  });
}

setOfkExportRenderer(requestOfkRender);
